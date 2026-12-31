/**
 * File Service
 * Core business logic for file operations
 */

/* global NodeJS */

import { setTimeout as delay } from 'node:timers/promises';
import type { Readable } from 'node:stream';
import { Model } from 'mongoose';
import { StorageService, FileStats } from './StorageService.js';
import { ProcessingService } from './ProcessingService.js';
import { EventEmitter } from './EventEmitter.js';
import { 
  FileModel, 
  FileQuery,
  FileType,
  ProcessingStatus,
  Resolution
} from '../shared/contracts/files.api.js';
import {
  CreateFileDTO,
  UpdateFileDTO,
  validateCreateFileDTO,
  validateUpdateFileDTO,
  applyFileUpdate
} from '../shared/contracts/files.dto.js';
import { 
  FileDocument, 
  transformFileDocument 
} from '../shared/contracts/files.mongoose.js';
import { generateId } from '../shared/utils/id.js';

export interface FileUploadData {
  fileData: Readable;
  originalName: string;
  mimeType: string;
  shootId: string;
  tags?: string[];
}

export interface FileListResult {
  files: FileModel[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

export class FileService {
  constructor(
    private readonly fileModel: Model<FileDocument>,
    private readonly storageService: StorageService,
    private readonly processingService: ProcessingService,
    private readonly eventEmitter: EventEmitter
  ) {}

  /**
   * Upload and store a new file
   */
  async uploadFile(data: FileUploadData): Promise<FileModel> {
    const fileId = generateId();
    
    // Determine file type from MIME type and filename
    const fileType = this.determineFileType(data.mimeType, data.originalName);
    
    // Check if this is a photographer-only file
    const photographerOnly = fileType === 'sidecar' || fileType === 'config';
    
    // Store file to filesystem
    const { storagePath, size } = await this.storageService.storeFile(
      fileId, 
      data.fileData, 
      data.originalName
    );

    // Create file DTO
    const createDTO: CreateFileDTO = {
      originalName: data.originalName,
      shootId: data.shootId,
      size,
      mimeType: data.mimeType,
      storagePath,
      type: fileType,
      tags: data.tags,
      photographerOnly,
      sidecarType: this.getSidecarType(data.originalName, fileType),
    };

    if (!validateCreateFileDTO(createDTO)) {
      throw new Error('Invalid file data');
    }

    // Create database record
    const fileDoc = new this.fileModel({
      _id: fileId,
      filename: data.originalName,
      ...createDTO,
    });

    const savedDoc = await fileDoc.save();
    const fileModel = transformFileDocument(savedDoc);

    // Emit file uploaded event
    await this.eventEmitter.emitFileUploaded({
      fileId,
      originalName: data.originalName,
      shootId: data.shootId,
      size,
      mimeType: data.mimeType,
      storagePath,
      fileType,
      uploadedAt: fileModel.createdAt,
    });

    return fileModel;
  }

  /**
   * Get file by ID
   */
  async getFileById(fileId: string): Promise<FileModel | null> {
    const doc = await this.fileModel.findById(fileId);
    return doc ? transformFileDocument(doc) : null;
  }

  /**
   * List files with filtering and pagination
   */
  async listFiles(query: FileQuery): Promise<FileListResult> {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100); // Max 100 items per page
    const skip = (page - 1) * limit;

    // Build filter
    const filter = {
      ...(query.shootId && { shootId: query.shootId }),
      ...(query.type && { type: query.type }),
      ...(query.processingStatus && { processingStatus: query.processingStatus }),
      ...(query.photographerOnly !== undefined && { photographerOnly: query.photographerOnly }),
      ...(query.tags?.length && { tags: { $in: query.tags } })
    };

    // Execute queries in parallel
    const [docs, total] = await Promise.all([
      this.fileModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.fileModel.countDocuments(filter)
    ]);

    return {
      files: docs.map(transformFileDocument),
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Update file metadata
   */
  async updateFile(fileId: string, update: UpdateFileDTO): Promise<FileModel | null> {
    if (!validateUpdateFileDTO(update)) {
      throw new Error('Invalid update data');
    }

    const doc = await this.fileModel.findById(fileId);
    if (!doc) {
      return null;
    }

    // Apply update
    const currentModel = transformFileDocument(doc);
    const updatedModel = applyFileUpdate(currentModel, update);

    // Update document
    Object.assign(doc, {
      filename: updatedModel.filename,
      processingStatus: updatedModel.processingStatus,
      publicUrl: updatedModel.publicUrl,
      thumbnailUrl: updatedModel.thumbnailUrl,
      metadata: updatedModel.metadata,
      tags: updatedModel.tags,
      updatedAt: new Date(),
    });

    const savedDoc = await doc.save();
    return transformFileDocument(savedDoc);
  }

  /**
   * Deletes a file everywhere. The record goes last, so after a failure the file
   * is still listed (as failed) and can be deleted again.
   */
  async deleteFile(fileId: string): Promise<boolean> {
    // No longer "processing", so web sizes still being made are not announced
    const doc = await this.fileModel.findByIdAndUpdate(fileId, { processingStatus: 'failed' });
    if (!doc) {
      return false;
    }
    const { shootId, filename, storagePath } = transformFileDocument(doc);

    // Takes it out of the gallery and off the public site
    await this.eventEmitter.emitFileDeleted({
      fileId,
      shootId,
      originalName: filename,
      deletedAt: new Date().toISOString(),
      cleanupStatus: 'completed',
    });
    await this.storageService.deleteFile(storagePath);
    await this.storageService.deleteVariants(fileId);
    await this.fileModel.deleteOne({ _id: fileId });

    return true;
  }

  /**
   * Storage path of a file at a given resolution
   */
  getStoragePath(file: FileModel, resolution: Resolution): string {
    return resolution === 'original'
      ? file.storagePath
      : this.storageService.variantPath(file.id, resolution);
  }

  /**
   * Get file statistics for download (ADR-026 requirement)
   */
  async getFileStats(storagePath: string): Promise<FileStats> {
    return await this.storageService.getFileStats(storagePath);
  }

  /**
   * Create download stream for file
   */
  async createDownloadStream(
    fileId: string,
    options?: { start?: number; end?: number },
    resolution: Resolution = 'original'
  ): Promise<NodeJS.ReadableStream> {
    const file = await this.getFileById(fileId);
    if (!file) {
      throw new Error('File not found');
    }

    return this.storageService.createReadStream(this.getStoragePath(file, resolution), options);
  }

  /**
   * Get files by shoot ID
   */
  async getFilesByShootId(shootId: string): Promise<FileModel[]> {
    const docs = await this.fileModel
      .find({ shootId })
      .sort({ createdAt: -1 })
      .exec();
    
    return docs.map(transformFileDocument);
  }

  /**
   * Absolute path of a file's original on disk
   */
  resolveOriginalPath(file: FileModel): string {
    return this.storageService.resolvePath(file.storagePath);
  }

  /**
   * Get files by IDs
   */
  async getFilesByIds(fileIds: string[]): Promise<FileModel[]> {
    const docs = await this.fileModel
      .find({ _id: { $in: fileIds } })
      .exec();
    
    return docs.map(transformFileDocument);
  }

  /**
   * Record the outcome of processing and announce it
   */
  private async finishProcessing(
    file: FileModel,
    status: Extract<ProcessingStatus, 'completed' | 'failed'>,
    details: Record<string, unknown>,
    thumbnailUrl?: string,
    display?: { width: number; height: number }
  ): Promise<void> {
    const result = await this.fileModel.updateOne(
      { _id: file.id, processingStatus: 'processing' },
      { $set: { processingStatus: status, metadata: details, ...(thumbnailUrl && { thumbnailUrl }) } }
    );

    if (!result.matchedCount) {
      // Deleted meanwhile: its web sizes were written after the deletion
      await this.storageService.deleteVariants(file.id);
      return;
    }

    await this.eventEmitter.emitFileProcessed({
      fileId: file.id,
      shootId: file.shootId,
      filename: file.filename,
      fileType: file.type,
      ...display,
      processingStatus: status,
      processingDetails: details,
      processedAt: new Date().toISOString(),
    });
  }

  /**
   * Determine file type from MIME type and filename
   */
  private determineFileType(mimeType: string, filename?: string): FileType {
    const extension = filename?.toLowerCase().split('.').pop();
    
    // Sidecar/Config file formats (photographer-only access per TypeSpec comments)
    const sidecarExtensions = ['xmp']; // Adobe Lightroom/Photoshop sidecar
    const configExtensions = ['psd', 'psb', 'cos', 'col', 'afphoto', 'xcf']; // Editor project files

    if (extension && sidecarExtensions.includes(extension)) {
      return 'sidecar';
    }
    if (extension && configExtensions.includes(extension)) {
      return 'config';
    }
    
    // Standard image formats
    if (mimeType.startsWith('image/jpeg')) {return 'jpeg';}
    if (mimeType.startsWith('image/png')) {return 'png';}
    if (mimeType.startsWith('video/')) {return 'video';}
    
    // RAW formats based on file-service.tsp comments
    const rawFormats = [
      'image/x-canon-cr2', 'image/x-canon-cr3', // Canon: .CR2, .CR3
      'image/x-nikon-nef', 'image/x-nikon-nrw', // Nikon: .NEF, .NRW
      'image/x-sony-arw', // Sony: .ARW
      'image/x-olympus-orf', // Olympus: .ORF
      'image/x-adobe-dng', // Leica: .DNG, .RWL
      'image/x-hasselblad-3fr', 'image/x-hasselblad-fff', // Hasselblad: .3FR, .FFF
      'image/x-phaseone-iiq', // Phase One: .IIQ
    ];
    
    if (rawFormats.includes(mimeType)) {return 'raw';}
    
    // Check by file extension for RAW formats
    const rawExtensions = ['cr2', 'cr3', 'nef', 'nrw', 'arw', 'orf', 'dng', 'rwl', '3fr', 'fff', 'iiq'];
    if (extension && rawExtensions.includes(extension)) {return 'raw';}
    
    // Default to jpeg for unknown image types
    if (mimeType.startsWith('image/')) {return 'jpeg';}
    
    return 'raw'; // Default fallback
  }

  /**
   * Get sidecar type from filename and file type
   */
  private getSidecarType(
    filename: string,
    fileType: FileType
  ): 'xmp' | 'psd' | 'psb' | 'cos' | 'col' | 'afphoto' | 'xcf' | undefined {
    if (fileType !== 'sidecar' && fileType !== 'config') {
      return undefined;
    }
    
    const extension = filename.toLowerCase().split('.').pop();
    
    // Map extensions to sidecar types per TypeSpec comments
    switch (extension) {
      case 'xmp': return 'xmp'; // Adobe Lightroom/Photoshop sidecar
      case 'psd': return 'psd'; // Adobe Photoshop internal project
      case 'psb': return 'psb'; // Adobe Photoshop large docs
      case 'cos': return 'cos'; // Capture One
      case 'col': return 'col'; // Capture One
      case 'afphoto': return 'afphoto'; // Affinity Photo
      case 'xcf': return 'xcf'; // GIMP
      default: return undefined;
    }
  }

  async startProcessing(concurrency: number): Promise<() => Promise<void>> {
    await this.fileModel.updateMany({ processingStatus: 'processing' }, { processingStatus: 'pending' });
    const controller = new AbortController();
    const { signal } = controller;
    const worker = async (): Promise<void> => {
      while (!signal.aborted) {
        try {
          const doc = await this.fileModel.findOneAndUpdate(
            { processingStatus: 'pending' },
            { processingStatus: 'processing' },
            { sort: { createdAt: 1 }, new: true }
          );
          if (doc) {
            await this.processFile(transformFileDocument(doc));
            continue;
          }
        } catch (error) {
          // eslint-disable-next-line no-console
          console.error('File processing failed', error);
        }
        await delay(250, undefined, { signal }).catch(() => undefined);
      }
    };
    const workers = Array.from({ length: concurrency }, worker);
    return async () => {
      controller.abort();
      await Promise.all(workers);
    };
  }

  private async processFile(file: FileModel): Promise<void> {
    let metadata;
    try {
      metadata = await this.processingService.processFile(file);
    } catch (error) {
      await this.finishProcessing(file, 'failed', {
        errorMessage: error instanceof Error ? error.message : 'Unknown error'
      });
      return;
    }
    const thumbnailUrl = metadata.processing?.variants.includes('thumb')
      ? `/files/${file.id}/download?resolution=thumb`
      : undefined;
    await this.finishProcessing(file, 'completed', { ...metadata }, thumbnailUrl, metadata.processing?.display);
  }
}
