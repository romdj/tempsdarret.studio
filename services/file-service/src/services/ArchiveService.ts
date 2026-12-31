/**
 * Archive Service
 * Handles creation and management of file archives
 */

/* global NodeJS */

import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import fs from 'fs/promises';
import path from 'path';
import { Model } from 'mongoose';
import { writeZip } from './zip.js';
import { shootLanguage, shootTitle } from '../persistence/shoots.js';
import { FileService } from './FileService.js';
import { EventEmitter } from './EventEmitter.js';
import {
  ArchiveModel,
  ArchiveType,
  FileModel
} from '../shared/contracts/files.api.js';
import { 
  ArchiveDocument, 
  transformArchiveDocument 
} from '../shared/contracts/files.mongoose.js';
import { generateId } from '../shared/utils/id.js';

export interface CreateArchiveRequest {
  shootId: string;
  type: ArchiveType;
  fileIds?: string[];
  includePhotographerOnly?: boolean;
  requestedBy: string;
}

export interface ArchiveConfig {
  basePath: string;
  defaultExpirationDays: number;
}

export class ArchiveService {
  constructor(
    private readonly archiveModel: Model<ArchiveDocument>,
    private readonly fileService: FileService,
    private readonly eventEmitter: EventEmitter,
    private readonly config: ArchiveConfig
  ) {}

  /**
   * Create a new archive
   */
  async createArchive(request: CreateArchiveRequest): Promise<ArchiveModel> {
    const archiveId = generateId();
    
    // Get files to include in archive
    let files = request.fileIds 
      ? await this.fileService.getFilesByIds(request.fileIds)
      : await this.fileService.getFilesByShootId(request.shootId);

    // Filter files by archive type
    files = this.filterFilesByType(files, request.type)
      // Ids come from the caller: never let them reach into another shoot
      .filter(file => file.shootId === request.shootId)
      .filter(file => request.includePhotographerOnly === true || !file.photographerOnly);
    
    if (files.length === 0) {
      throw new Error(`No files found for archive type: ${request.type}`);
    }

    const selected = new Set(files.map(file => file.id));
    const fileIds = request.fileIds
      ? [...new Set(request.fileIds)].filter(id => selected.has(id))
      : [...selected];
    const includesPhotographerOnly = files.some(file => file.photographerOnly);
    const { shootId, type } = request;
    // Only the first request decides entry order. The unique key compares sets.
    const requestKey = createHash('sha256')
      .update(JSON.stringify([shootId, type, includesPhotographerOnly, [...fileIds].sort()]))
      .digest('hex');

    await this.archiveModel.updateOne(
      { requestKey, status: 'completed', expiresAt: { $lte: new Date() } },
      { $unset: { requestKey: 1 } }
    );
    const doc = await this.archiveModel.findOneAndUpdate(
      { requestKey },
      {
        $setOnInsert: {
          _id: archiveId, shootId, type, fileIds, includesPhotographerOnly,
          size: 0, status: 'pending', downloadUrl: `/files/archives/${archiveId}/download`
        },
        $addToSet: { requestedBy: request.requestedBy }
      },
      { upsert: true, new: true }
    );
    const archive = transformArchiveDocument(doc);
    if (archive.id !== archiveId) {return archive;}

    await this.eventEmitter.emitArchiveCreated({
      archiveId, shootId, archiveType: type, fileCount: files.length,
      estimatedSize: files.reduce((total, file) => total + file.size, 0),
      status: 'pending', createdAt: archive.createdAt
    });
    return archive;
  }

  /**
   * Get archive by ID
   */
  async getArchiveById(archiveId: string): Promise<ArchiveModel | null> {
    const doc = await this.archiveModel.findById(archiveId);
    return doc ? transformArchiveDocument(doc) : null;
  }

  /**
   * Get archives by shoot ID
   */
  async getArchivesByShootId(shootId: string): Promise<ArchiveModel[]> {
    const docs = await this.archiveModel
      .find({ shootId })
      .sort({ createdAt: -1 })
      .exec();
    
    return docs.map(transformArchiveDocument);
  }

  /**
   * Create download stream for archive
   */
  async createArchiveDownloadStream(
    archiveId: string, range?: { start: number; end: number }
  ): Promise<NodeJS.ReadableStream> {
    const handle = await fs.open(this.getArchivePath(archiveId), 'r');
    return handle.createReadStream(range);
  }

  /**
   * Delete archive
   */
  async deleteArchive(archiveId: string): Promise<boolean> {
    const doc = await this.archiveModel.findById(archiveId);
    if (!doc) {
      return false;
    }

    // The record goes last, so a ZIP the disk refuses to delete is tried again
    await fs.rm(this.getArchivePath(archiveId), { force: true });
    await this.archiveModel.deleteOne({ _id: archiveId });
    return true;
  }

  /**
   * Takes a deleted file out of the ZIPs: a finished one is deleted, one being
   * written starts again without the file.
   */
  async discardWithFile(fileId: string): Promise<void> {
    for (const { _id } of await this.archiveModel.find({ fileIds: fileId, status: 'completed' }).select('_id')) {
      await this.deleteArchive(_id);
    }
    await this.archiveModel.updateMany({ fileIds: fileId, status: 'processing' }, { status: 'pending' });
  }

  /**
   * Cleanup expired archives
   */
  async cleanupExpiredArchives(): Promise<number> {
    const expiredArchives = await this.archiveModel.find({
      status: 'completed', expiresAt: { $lte: new Date() }
    });

    let cleanedCount = 0;
    for (const archive of expiredArchives) {
      try {
        const archiveId = String(archive._id);
        await this.deleteArchive(archiveId);
        cleanedCount++;
      } catch (error) {
        // eslint-disable-next-line no-console
        console.error(`Failed to cleanup archive ${String(archive._id)}:`, error);
      }
    }

    return cleanedCount;
  }

  async startProcessing(): Promise<() => Promise<void>> {
    await this.archiveModel.init();
    const interrupted = await this.archiveModel.find({ status: 'processing' }).select('_id');
    for (const doc of interrupted) {
      const destination = this.getArchivePath(doc._id);
      await fs.rm(destination + '.tmp', { force: true });
      await fs.rm(destination, { force: true });
    }
    await this.archiveModel.updateMany({ status: 'processing' }, { status: 'pending' });
    const controller = new AbortController();
    const worker = this.run(controller.signal);
    return async () => {
      controller.abort();
      await worker;
    };
  }

  private async run(signal: AbortSignal): Promise<void> {
    while (!signal.aborted) {
      try {
        const job = await this.archiveModel.findOneAndUpdate(
          { status: 'pending' }, { status: 'processing' }, { sort: { createdAt: 1 }, new: true }
        );
        if (job) {
          await this.generate(job, signal);
          continue;
        }
      } catch (error) {
        // eslint-disable-next-line no-console
        console.error('Archive worker failed', error);
      }
      await delay(250, undefined, { signal }).catch(() => undefined);
    }
  }

  private async generate(job: ArchiveDocument, signal: AbortSignal): Promise<void> {
    const archiveId = job._id;
    const destination = this.getArchivePath(archiveId);
    let size: number;
    try {
      const files = await this.fileService.getFilesByIds(job.fileIds);
      if (!files.length) {throw new Error('All selected files were deleted');}
      const byId = new Map(files.map(file => [file.id, file]));
      const total = files.reduce((sum, file) => sum + file.size, 0);
      await fs.mkdir(path.dirname(destination), { recursive: true });
      const { bavail, bsize } = await fs.statfs(path.dirname(destination));
      if (bavail * bsize < total * 1.05) {
        throw Object.assign(new Error('Not enough disk space for ZIP'), { code: 'ENOSPC' });
      }
      const entries = job.fileIds.flatMap(id => {
        const file = byId.get(id);
        return file ? [{
          filename: file.filename,
          source: this.fileService.resolveOriginalPath(file),
          deleted: async (): Promise<boolean> => !await this.fileService.getFileById(id)
        }] : [];
      });
      size = await writeZip(destination, entries, signal);
      signal.throwIfAborted();
    } catch (error) {
      if (signal.aborted) {
        await fs.rm(destination, { force: true });
        await this.archiveModel.updateOne({ _id: archiveId }, { status: 'pending' });
        return;
      }
      const failureCode = (error as NodeJS.ErrnoException).code === 'ENOSPC' ? 'NO_SPACE' : 'GENERATION_FAILED';
      // eslint-disable-next-line no-console
      console.error(`Archive ${archiveId} failed: ${failureCode}`, error);
      await this.archiveModel.updateOne({ _id: archiveId }, {
        $set: { status: 'failed', failureCode }, $unset: { requestKey: 1 }
      });
      return;
    }

    const readyAt = new Date();
    const expiresAt = new Date(readyAt.getTime() + this.config.defaultExpirationDays * 86400000);
    const ready = await this.archiveModel.findOneAndUpdate(
      { _id: archiveId, status: 'processing' }, { status: 'completed', size, expiresAt }, { new: true }
    );
    if (!ready) {
      // Its shoot or one of its files was deleted while the ZIP was being written
      await fs.rm(destination, { force: true });
      return;
    }
    if (!ready.requestedBy.length) {return;}
    await this.eventEmitter.emitArchiveReady({
      archiveId, shootId: ready.shootId, requestedBy: ready.requestedBy,
      shootTitle: await shootTitle(ready.shootId), language: await shootLanguage(ready.shootId),
      finalSize: size,
      downloadUrl: ready.downloadUrl, expiresAt: expiresAt.toISOString(), readyAt: readyAt.toISOString()
    });
  }

  /**
   * Filter files by archive type
   */
  private filterFilesByType(
    files: FileModel[],
    type: ArchiveType
  ): FileModel[] {
    switch (type) {
      case 'jpeg':
        return files.filter(f => f.type === 'jpeg');
      case 'raw':
        return files.filter(f => f.type === 'raw');
      case 'complete':
        return files; // Include all files
      default:
        throw new Error(`Unknown archive type: ${type}`);
    }
  }

  /**
   * Get archive file path
   */
  private getArchivePath(archiveId: string): string {
    // Must not depend on today's date: archives outlive the month they are made in
    return path.join(this.config.basePath, 'archives', `${archiveId}.zip`);
  }
}
