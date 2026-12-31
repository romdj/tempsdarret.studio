/**
 * File Handlers
 * HTTP request handlers implementing ADR-026 download progress requirements
 */

import { finished } from 'node:stream/promises';
import { FastifyRequest, FastifyReply } from 'fastify';
import { canAccessShoot, sessionOf, type Session } from '@tempsdarret/shared/auth';
import { isGuest } from '../persistence/guests.js';
import { isDelivered, shootExists, shootTitle } from '../persistence/shoots.js';
import { FileService } from '../services/FileService.js';
import { ArchiveService } from '../services/ArchiveService.js';
import {
  FileQuery,
  CreateArchiveRequest,
  SuccessResponse,
  PaginatedResponse,
  ApiError,
  FileModel,
  ArchiveModel,
  Resolution,
  VARIANT_RESOLUTIONS
} from '../shared/contracts/files.api.js';
import { config } from '../config/index.js';
import { FileTooLargeError } from '../services/StorageService.js';
import { disposition, downloadRange } from './download.js';

interface UploadFailure {
  filename: string;
  code: 'FILE_TOO_LARGE' | 'UPLOAD_FAILED';
}

const isResolution = (value: string): value is Resolution =>
  value === 'original' || VARIANT_RESOLUTIONS.some((resolution) => resolution === value);

const shootNotFound = (reply: FastifyReply): ApiError => {
  reply.code(404);
  return { success: false, error: { code: 'SHOOT_NOT_FOUND', message: 'Shoot not found' } };
};

// Clients see a shoot once it is delivered, not while photos are being sorted
const canSeeShoot = async (session: Session, shootId: string): Promise<boolean> =>
  session.role === 'photographer' ||
  (canAccessShoot(session, shootId) && await isDelivered(shootId));

// Editing files (sidecars, Photoshop projects) stay with the photographer
const canAccessFile = async (session: Session, file: FileModel): Promise<boolean> =>
  session.role === 'photographer' ||
  (!file.photographerOnly && await canSeeShoot(session, file.shootId));

// Guests get the web and print sizes, never the original, RAW files or a ZIP
const canDownloadAsGuest = async (
  session: Session, file: FileModel, resolution: Resolution
): Promise<boolean> =>
  resolution !== 'original' && !file.photographerOnly &&
  await isGuest(file.shootId, session.email) && await isDelivered(file.shootId);

// A photographer's archive may hold editing files, so clients cannot fetch it
const canAccessArchive = async (session: Session, archive: ArchiveModel): Promise<boolean> =>
  session.role === 'photographer' ||
  (!archive.includesPhotographerOnly && await canSeeShoot(session, archive.shootId));

export class FileHandlers {
  constructor(
    private readonly fileService: FileService,
    private readonly archiveService: ArchiveService
  ) {}

  async uploadFile(request: FastifyRequest, reply: FastifyReply): Promise<
    SuccessResponse<FileModel[]> | ApiError |
    { success: false; data: FileModel[]; failed: UploadFailure[] }
  > {
    const data: FileModel[] = [];
    const failed: UploadFailure[] = [];
    let shootId = '';
    const tags: string[] = [];
    let started = false;
    const wrongOrder = (): ApiError => {
      reply.code(400);
      return { success: false, error: { code: 'SHOOT_ID_FIRST', message: 'Send shootId and tags before files' } };
    };

    if (request.isMultipart()) {
      try {
        for await (const part of request.parts({ limits: { fileSize: config.storage.maxFileSize } })) {
          if (part.type === 'field') {
            if (started && (part.fieldname === 'shootId' || part.fieldname === 'tags')) {return wrongOrder();}
            if (part.fieldname === 'shootId') {shootId = String(part.value);}
            if (part.fieldname === 'tags') {tags.push(String(part.value));}
            continue;
          }
          if (!shootId) {return wrongOrder();}
          if (!started && !await shootExists(shootId)) {return shootNotFound(reply);}
          started = true;
          try {
            const file = await this.fileService.uploadFile({
              fileData: part.file, originalName: part.filename, mimeType: part.mimetype, shootId, tags
            });
            if (!await shootExists(shootId)) {
              // Deleted during the upload, maybe after its other files were removed
              await this.fileService.deleteFile(file.id);
              return shootNotFound(reply);
            }
            data.push(file);
          } catch (error) {
            part.file.resume();
            failed.push({
              filename: part.filename,
              code: error instanceof FileTooLargeError ? 'FILE_TOO_LARGE' : 'UPLOAD_FAILED'
            });
          }
        }
      } finally {
        // A refused upload is still arriving: answer once it is in, or the browser hangs
        request.raw.unpipe();
        request.raw.resume();
        await finished(request.raw).catch(() => undefined);
      }
    }
    if (!started) {
      reply.code(400);
      return { success: false, error: { code: 'INVALID_FILE', message: 'File data and filename are required' } };
    }
    if (failed.length) {
      reply.code(!data.length && failed.every(f => f.code === 'FILE_TOO_LARGE') ? 413 : 207);
      return { success: false, data, failed };
    }
    reply.code(201);
    return { success: true, data };
  }

  /**
   * List files with filtering
   */
  async listFiles(
    request: FastifyRequest<{ Querystring: FileQuery }>,
    reply: FastifyReply
  ): Promise<PaginatedResponse<FileModel> | ApiError> {
    try {
      const session = sessionOf(request);
      const isClient = session.role === 'client';
      if (isClient && !await canSeeShoot(session, request.query.shootId ?? '')) {
        reply.code(403);
        return {
          success: false,
          error: { code: 'FORBIDDEN', message: 'Ask for one of your own shoots' },
        };
      }
      const query = isClient ? { ...request.query, photographerOnly: false } : request.query;
      const result = await this.fileService.listFiles(query);

      return {
        success: true,
        data: result.files,
        pagination: result.pagination,
      };
    } catch (error) {
      reply.code(500);
      return {
        success: false,
        error: {
          code: 'LIST_FAILED',
          message: error instanceof Error ? error.message : 'Failed to list files',
        },
      };
    }
  }

  /**
   * Get file by ID
   */
  async getFile(
    request: FastifyRequest<{ Params: { fileId: string } }>,
    reply: FastifyReply
  ): Promise<SuccessResponse<FileModel> | ApiError> {
    try {
      const { fileId } = request.params;
      const file = await this.fileService.getFileById(fileId);

      if (!file || !await canAccessFile(sessionOf(request), file)) {
        reply.code(404);
        return {
          success: false,
          error: {
            code: 'FILE_NOT_FOUND',
            message: 'File not found',
          },
        };
      }

      return {
        success: true,
        data: file,
      };
    } catch (error) {
      reply.code(500);
      return {
        success: false,
        error: {
          code: 'GET_FAILED',
          message: error instanceof Error ? error.message : 'Failed to get file',
        },
      };
    }
  }

  /**
   * Download file with progress support (ADR-026)
   * MUST include Content-Length header for browser progress bars
   *
   * This method handles file downloads with range request support.
   * It retrieves file metadata, validates existence, handles partial content requests,
   * sets appropriate headers for download progress tracking, and streams the file data.
   */
  async downloadFile(
    request: FastifyRequest<{ Params: { fileId: string }; Querystring: { resolution?: string } }>,
    reply: FastifyReply
  ): Promise<void> {
    try {
      const { fileId } = request.params;
      const resolution = request.query.resolution ?? 'original';
      if (!isResolution(resolution)) {
        reply.code(400).send({
          success: false,
          error: { code: 'INVALID_RESOLUTION', message: 'Unknown photo size' },
        });
        return;
      }
      const file = await this.fileService.getFileById(fileId);

      const session = sessionOf(request);
      if (!file || !(
        await canAccessFile(session, file) || await canDownloadAsGuest(session, file, resolution)
      )) {
        reply.code(404).send({
          success: false,
          error: {
            code: 'FILE_NOT_FOUND',
            message: 'File not found',
          },
        });
        return;
      }

      // Get file stats for Content-Length (critical per ADR-026)
      const stats = await this.fileService.getFileStats(
        this.fileService.getStoragePath(file, resolution)
      );
      if (!stats.exists) {
        reply.code(404).send({
          success: false,
          error: {
            code: 'FILE_DATA_NOT_FOUND',
            message: 'File data not found on storage',
          },
        });
        return;
      }

      const etag = `"${fileId}-${stats.size}-${stats.mtimeMs}"`;
      const range = downloadRange(request.headers, reply, stats.size, etag);
      if (range === null) {
        reply.send();
        return;
      }
      const isOriginal = resolution === 'original';
      reply.header('Content-Type', isOriginal ? file.mimeType || 'application/octet-stream' : 'image/jpeg');
      reply.header('Content-Disposition', disposition(file.filename));
      reply.header('Cache-Control', 'private, max-age=0'); // Prevent caching large files
      
      const stream = await this.fileService.createDownloadStream(fileId, range, resolution);
      // Awaiting the reply keeps Fastify from ending the response before the
      // stream has been sent.
      await reply.send(stream);

    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('Download error:', error);
      reply.code(500).send({
        success: false,
        error: {
          code: 'DOWNLOAD_FAILED',
          message: error instanceof Error ? error.message : 'Failed to download file',
        },
      });
    }
  }

  /**
   * Delete file
   */
  async deleteFile(
    request: FastifyRequest<{ Params: { fileId: string } }>,
    reply: FastifyReply
  ): Promise<SuccessResponse<{ deleted: boolean }> | ApiError> {
    try {
      const { fileId } = request.params;
      // First, so a file is not gone from the list while a ZIP still holds it
      await this.archiveService.discardWithFile(fileId);
      const deleted = await this.fileService.deleteFile(fileId);
      if (!deleted) {
        reply.code(404);
        return { success: false, error: { code: 'FILE_NOT_FOUND', message: 'File not found' } };
      }
      // Again, for a ZIP asked for in the meantime
      await this.archiveService.discardWithFile(fileId);

      return {
        success: true,
        data: { deleted },
      };
    } catch (error) {
      reply.code(500);
      return {
        success: false,
        error: {
          code: 'DELETE_FAILED',
          message: error instanceof Error ? error.message : 'Failed to delete file',
        },
      };
    }
  }

  /**
   * Create archive
   */
  async createArchive(
    request: FastifyRequest<{ Body: CreateArchiveRequest }>,
    reply: FastifyReply
  ): Promise<SuccessResponse<ArchiveModel> | ApiError> {
    try {
      const { shootId, type, fileIds } = request.body;
      const session = sessionOf(request);
      if (session.role === 'photographer' && !await shootExists(shootId)) {
        return shootNotFound(reply);
      }
      if (!await canSeeShoot(session, shootId)) {
        reply.code(403);
        return {
          success: false,
          error: { code: 'FORBIDDEN', message: 'Ask for one of your own shoots' },
        };
      }
      
      const archive = await this.archiveService.createArchive({
        shootId,
        type,
        fileIds,
        requestedBy: session.email,
        includePhotographerOnly: session.role === 'photographer',
      });

      return {
        success: true,
        data: archive,
      };
    } catch (error) {
      reply.code(400);
      return {
        success: false,
        error: {
          code: 'ARCHIVE_CREATION_FAILED',
          message: error instanceof Error ? error.message : 'Failed to create archive',
        },
      };
    }
  }

  /**
   * Get archive by ID
   */
  async getArchive(
    request: FastifyRequest<{ Params: { archiveId: string } }>,
    reply: FastifyReply
  ): Promise<SuccessResponse<ArchiveModel> | ApiError> {
    try {
      const { archiveId } = request.params;
      const archive = await this.archiveService.getArchiveById(archiveId);

      if (!archive || !await canAccessArchive(sessionOf(request), archive)) {
        reply.code(404);
        return {
          success: false,
          error: {
            code: 'ARCHIVE_NOT_FOUND',
            message: 'Archive not found',
          },
        };
      }

      return {
        success: true,
        data: archive,
      };
    } catch (error) {
      reply.code(500);
      return {
        success: false,
        error: {
          code: 'GET_ARCHIVE_FAILED',
          message: error instanceof Error ? error.message : 'Failed to get archive',
        },
      };
    }
  }

  /**
   * Download archive with progress support (ADR-026)
   * MUST include Content-Length header for browser progress bars
   */
  async downloadArchive(
    request: FastifyRequest<{ Params: { archiveId: string } }>,
    reply: FastifyReply
  ): Promise<void> {
    try {
      const { archiveId } = request.params;
      const archive = await this.archiveService.getArchiveById(archiveId);

      if (archive?.status !== 'completed' || !await canAccessArchive(sessionOf(request), archive)) {
        reply.code(404).send({
          success: false,
          error: {
            code: 'ARCHIVE_NOT_READY',
            message: 'Archive not found or not ready for download',
          },
        });
        return;
      }

      // Check if archive has expired
      if (archive.expiresAt && new Date() >= new Date(archive.expiresAt)) {
        reply.code(410).send({
          success: false,
          error: {
            code: 'ARCHIVE_EXPIRED',
            message: 'Archive has expired',
          },
        });
        return;
      }

      const range = downloadRange(request.headers, reply, archive.size, `"${archive.id}"`);
      if (range === null) {
        await reply.send();
        return;
      }
      const title = await shootTitle(archive.shootId);
      const filename = title ? `${title.replace(/[\\/]/g, '_')}-${archive.type}.zip` : `archive_${archiveId}.zip`;
      reply.header('Content-Type', 'application/zip');
      reply.header('Content-Disposition', disposition(filename));
      reply.header('Cache-Control', 'private, max-age=0');

      const stream = await this.archiveService.createArchiveDownloadStream(archiveId, range);
      // Awaiting the reply keeps Fastify from ending the response before the
      // stream has been sent.
      await reply.send(stream);

    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('Archive download error:', error);
      reply.code(500).send({
        success: false,
        error: {
          code: 'ARCHIVE_DOWNLOAD_FAILED',
          message: error instanceof Error ? error.message : 'Failed to download archive',
        },
      });
    }
  }
}