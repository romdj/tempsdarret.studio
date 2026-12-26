/* global NodeJS */

import fs from 'fs/promises';
import path from 'path';
import { createReadStream, createWriteStream } from 'fs';
import { pipeline } from 'stream/promises';
import type { Readable } from 'node:stream';

export interface StorageConfig {
  basePath: string;
}

export interface FileStats {
  size: number;
  mtimeMs?: number;
  exists: boolean;
}

export class FileTooLargeError extends Error {}

export class StorageService {
  constructor(private readonly config: StorageConfig) {}

  async storeFile(
    fileId: string, stream: Readable & { truncated?: boolean }, originalName: string
  ): Promise<{ storagePath: string; size: number }> {
    const storagePath = this.generateStoragePath(fileId, originalName);
    const destination = this.resolvePath(storagePath);
    const directory = path.dirname(destination);
    const temporary = path.join(directory, `.${fileId}.upload`);
    await fs.mkdir(directory, { recursive: true });
    // The client can disconnect while the shoot or directory is being checked.
    if (stream.destroyed) {throw new Error('Upload interrupted');}
    try {
      const output = createWriteStream(temporary);
      await pipeline(stream, output);
      if (stream.truncated) {throw new FileTooLargeError();}
      if (!output.bytesWritten) {throw new Error('Empty file');}
      await fs.rename(temporary, destination);
      return { storagePath, size: output.bytesWritten };
    } catch (error) {
      await fs.rm(temporary, { force: true });
      throw error;
    }
  }

  async cleanupTemporaryFiles(): Promise<void> {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const entries = await fs.opendir(this.config.basePath, { recursive: true });
    for await (const entry of entries) {
      if (!entry.isFile() || !/^\..+\.upload$/.test(entry.name)) {continue;}
      const file = path.join(entry.parentPath, entry.name);
      try {
        if ((await fs.stat(file)).mtimeMs < cutoff) {await fs.unlink(file);}
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {throw error;}
      }
    }
  }

  /**
   * Get file stats (required for Content-Length per ADR-026)
   */
  async getFileStats(storagePath: string): Promise<FileStats> {
    const fullPath = path.join(this.config.basePath, storagePath);
    
    try {
      const stats = await fs.stat(fullPath);
      return {
        size: stats.size,
        mtimeMs: stats.mtimeMs,
        exists: true,
      };
    } catch {
      return {
        size: 0,
        exists: false,
      };
    }
  }

  /**
   * Create read stream for file download (primary strategy)
   */
  createReadStream(storagePath: string, options?: { start?: number; end?: number }): NodeJS.ReadableStream {
    const fullPath = path.join(this.config.basePath, storagePath);
    return createReadStream(fullPath, options);
  }

  /**
   * Delete file from filesystem
   */
  async deleteFile(storagePath: string): Promise<void> {
    const fullPath = path.join(this.config.basePath, storagePath);
    try {
      await fs.unlink(fullPath);
    } catch (error) {
      // File might not exist, which is okay for deletion
      console.warn(`Failed to delete file ${storagePath}:`, error);
    }
  }

  /**
   * Generate storage path following ADR-027 structure
   */
  private generateStoragePath(fileId: string, originalName: string): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const extension = path.extname(originalName) || '.bin';
    
    return `${year}/${month}/${fileId}${extension}`;
  }

  /**
   * Absolute path of a stored file
   */
  resolvePath(storagePath: string): string {
    return path.join(this.config.basePath, storagePath);
  }

  /**
   * Where a web-size version of a file lives, relative to the storage root
   */
  variantPath(fileId: string, resolution: string): string {
    return path.join('variants', fileId, `${resolution}.jpg`);
  }

  /**
   * Delete every web-size version of a file
   */
  async deleteVariants(fileId: string): Promise<void> {
    await fs.rm(this.resolvePath(path.join('variants', fileId)), { recursive: true, force: true });
  }

  /**
   * Ensure base storage directory exists
   */
  async ensureStorageDirectory(): Promise<void> {
    await fs.mkdir(this.config.basePath, { recursive: true });
  }
}