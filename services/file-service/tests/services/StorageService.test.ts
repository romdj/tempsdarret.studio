/**
 * StorageService Test Suite
 * Testing ADR-027 disk storage implementation
 */

import { Readable, Writable } from 'node:stream';
import { vi } from 'vitest';
import type { Mocked, MockedFunction } from 'vitest';
import fs from 'fs/promises';
import { createReadStream, createWriteStream } from 'fs';
import { StorageService, StorageConfig } from '../../src/services/StorageService.js';

// Mock fs operations
vi.mock('fs/promises');
vi.mock('fs');

const mockFs = fs as Mocked<typeof fs>;
const mockCreateReadStream = createReadStream as MockedFunction<typeof createReadStream>;
const mockCreateWriteStream = createWriteStream as MockedFunction<typeof createWriteStream>;

describe('StorageService', () => {
  let storageService: StorageService;
  let config: StorageConfig;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateWriteStream.mockImplementation(() => Object.assign(new Writable({
      write(_data, _encoding, done) { done(); }
    }), { bytesWritten: 17 }) as any);

    config = {
      basePath: '/data/files',
    };

    storageService = new StorageService(config);
  });

  describe('storeFile', () => {
    it('should store file with generated path', async () => {
      const fileId = 'file123';
      const data = Buffer.from('test file content');
      const originalName = 'test.jpg';

      mockFs.mkdir.mockResolvedValue(undefined);

      const { storagePath } = await storageService.storeFile(fileId, Readable.from(data), originalName);

      expect(storagePath).toMatch(/^\d{4}\/\d{2}\/file123\.jpg$/);
      expect(mockFs.mkdir).toHaveBeenCalledWith(
        expect.stringContaining('/data/files/'),
        { recursive: true }
      );
      expect(mockFs.rename).toHaveBeenCalledWith(
        expect.stringContaining(`.${fileId}.upload`),
        expect.stringContaining(`${fileId}.jpg`)
      );
    });

    it('should handle different file extensions', async () => {
      const testCases = [
        { name: 'image.cr2', expected: '.cr2' },
        { name: 'document.pdf', expected: '.pdf' },
        { name: 'noextension', expected: '.bin' },
      ];

      mockFs.mkdir.mockResolvedValue(undefined);

      for (const testCase of testCases) {
        const { storagePath } = await storageService.storeFile('fileId', Readable.from('test'), testCase.name);
        expect(storagePath).toContain(`fileId${testCase.expected}`);
      }
    });
  });

  describe('getFileStats', () => {
    it('should return file stats for existing file', async () => {
      const storagePath = '2024/01/file123.jpg';
      const mockStats = { size: 1024, mtimeMs: 42 };

      mockFs.stat.mockResolvedValue(mockStats as any);

      const stats = await storageService.getFileStats(storagePath);

      expect(stats).toEqual({
        size: 1024, mtimeMs: 42,
        exists: true,
      });
      expect(mockFs.stat).toHaveBeenCalledWith('/data/files/2024/01/file123.jpg');
    });

    it('should return non-existent stats for missing file', async () => {
      const storagePath = '2024/01/missing.jpg';

      mockFs.stat.mockRejectedValue(new Error('File not found'));

      const stats = await storageService.getFileStats(storagePath);

      expect(stats).toEqual({
        size: 0,
        exists: false,
      });
    });
  });

  describe('createReadStream', () => {
    it('should create read stream with options', () => {
      const storagePath = '2024/01/file123.jpg';
      const options = { start: 0, end: 1023 };
      const mockStream = {} as any;

      mockCreateReadStream.mockReturnValue(mockStream);

      const result = storageService.createReadStream(storagePath, options);

      expect(result).toBe(mockStream);
      expect(mockCreateReadStream).toHaveBeenCalledWith(
        '/data/files/2024/01/file123.jpg',
        options
      );
    });

    it('should create read stream without options', () => {
      const storagePath = '2024/01/file123.jpg';
      const mockStream = {} as any;

      mockCreateReadStream.mockReturnValue(mockStream);

      const result = storageService.createReadStream(storagePath);

      expect(result).toBe(mockStream);
      expect(mockCreateReadStream).toHaveBeenCalledWith(
        '/data/files/2024/01/file123.jpg',
        undefined
      );
    });
  });

  describe('deleteFile', () => {
    it('should delete file successfully', async () => {
      const storagePath = '2024/01/file123.jpg';

      mockFs.unlink.mockResolvedValue();

      await storageService.deleteFile(storagePath);

      expect(mockFs.unlink).toHaveBeenCalledWith('/data/files/2024/01/file123.jpg');
    });

    it('should handle file deletion errors gracefully', async () => {
      const storagePath = '2024/01/file123.jpg';

      mockFs.unlink.mockRejectedValue(new Error('File not found'));

      // Should not throw
      await expect(storageService.deleteFile(storagePath)).resolves.toBeUndefined();
    });
  });

  describe('generateStoragePath (private method tested via storeFile)', () => {
    it('should generate paths with current year/month', async () => {
      const fileId = 'file123';
      const originalName = 'test.jpg';
      const now = new Date();
      const expectedYear = now.getFullYear();
      const expectedMonth = String(now.getMonth() + 1).padStart(2, '0');

      mockFs.mkdir.mockResolvedValue(undefined);

      const { storagePath } = await storageService.storeFile(fileId, Readable.from('test'), originalName);

      expect(storagePath).toBe(`${expectedYear}/${expectedMonth}/${fileId}.jpg`);
    });
  });

  describe('ensureStorageDirectory', () => {
    it('should create base storage directory', async () => {
      mockFs.mkdir.mockResolvedValue(undefined);

      await storageService.ensureStorageDirectory();

      expect(mockFs.mkdir).toHaveBeenCalledWith(config.basePath, { recursive: true });
    });
  });
});