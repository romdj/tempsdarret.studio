import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { BinaryField, ExifTool } from 'exiftool-vendored';
import sharp from 'sharp';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ProcessingService } from '../../src/services/ProcessingService.js';
import { StorageService } from '../../src/services/StorageService.js';

let dir: string;
let service: ProcessingService;
const file = {
  id: 'photo', type: 'raw', storagePath: 'photo.nef', filename: 'photo.nef',
  shootId: 'shoot', size: 1, mimeType: 'image/x-nikon-nef', processingStatus: 'processing',
  createdAt: '', updatedAt: ''
} as const;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(tmpdir(), 'raw-test-'));
  service = new ProcessingService({
    concurrency: 2, enableMetadataExtraction: true, maxProcessingTimeMs: 30000
  }, new StorageService({ basePath: dir }));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await service.close();
  await fs.rm(dir, { recursive: true, force: true });
});

async function sample(width: number, orientation = 1, jpegOrientation?: number) {
  const raw = path.join(dir, file.storagePath);
  const image = sharp({ create: { width: 64, height: 32, channels: 3, background: 'red' } });
  await image.tiff().toFile(raw);
  const args = ['-n'];
  if (width) {
    const preview = image.resize(width).composite([{
      input: { create: { width: Math.floor(width / 2), height: Math.floor(width / 2), channels: 3, background: 'blue' } },
      gravity: 'northeast'
    }]).jpeg();
    if (jpegOrientation) {preview.withMetadata({ orientation: jpegOrientation });}
    await preview.toFile(path.join(dir, 'preview.jpg'));
    args.push(`-PhotoshopThumbnail<=${dir}/preview.jpg`);
  }
  const writer = new ExifTool({ ignoreShebang: true });
  try {
    await writer.write(raw, {
      Make: 'NIKON', Model: 'D850', Orientation: orientation, LensModel: 'Prime',
      DateTimeOriginal: '2025:06:01 12:00:00', FNumber: 4, ExposureTime: 0.005, ISO: 200, FocalLength: 50
    }, { writeArgs: args });
  } finally {
    await writer.end();
  }
}

it.each([
  [1, undefined, 1600, 800],
  [6, undefined, 800, 1600],
  [8, undefined, 800, 1600],
  [6, 1, 1600, 800],
  [6, 8, 800, 1600]
])('uses RAW orientation %i unless the JPEG specifies %s', async (orientation, own, width, height) => {
  await sample(1600, orientation, own);
  const extract = vi.spyOn(ExifTool.prototype, 'extractBinaryTag');
  const result = await service.processFile(file);
  expect(result.processing).toMatchObject({ display: { width, height }, variants: ['high', 'medium', 'thumb'] });
  expect(result.exif).toMatchObject({
    camera: 'NIKON D850', lens: 'Prime', aperture: 'f/4', shutterSpeed: '1/200s',
    iso: 200, focalLength: 50, dateTaken: expect.stringContaining('2025-06-01')
  });
  for (const [size, side] of [['high', 1600], ['medium', 1200], ['thumb', 400]] as const) {
    const info = await sharp(path.join(dir, 'variants', 'photo', size + '.jpg')).metadata();
    expect(Math.max(info.width, info.height)).toBe(side);
  }
  const pixel = await sharp(path.join(dir, 'variants', 'photo', 'thumb.jpg'))
    .extract({ left: 10, top: 10, width: 1, height: 1 }).raw().toBuffer();
  expect(pixel[2] > pixel[0]).toBe((own ?? orientation) === 8);
  expect(extract).toHaveBeenCalledOnce();
  await expect(fs.stat(extract.mock.calls[0][2])).rejects.toMatchObject({ code: 'ENOENT' });
});

it.each([0, 999])('keeps metadata without web sizes for a %i pixel preview', async width => {
  await sample(width);
  const result = await service.processFile(file);
  expect(result.processing?.variants).toEqual([]);
  expect(result.exif?.camera).toBe('NIKON D850');
});

it('accepts 1000 pixels and shares one bounded pool until close', async () => {
  await sample(1000);
  const read = vi.spyOn(ExifTool.prototype, 'read');
  const result = await service.processFile(file);
  expect(result.processing?.display).toEqual({ width: 1000, height: 500 });
  await service.processFile(file);
  const tool = read.mock.contexts[0];
  expect(read.mock.contexts[1]).toBe(tool);
  expect(tool.options.maxProcs).toBe(2);
  expect(tool.pids.length).toBeGreaterThan(0);
  await service.close();
  expect(tool.ended).toBe(true);
  expect(tool.pids).toEqual([]);
});

it('extracts only the largest embedded image by byte length', async () => {
  vi.spyOn(ExifTool.prototype, 'read').mockResolvedValue({
    SourceFile: file.storagePath, errors: [],
    JpgFromRaw: new BinaryField(4000, ''),
    PreviewImage: new BinaryField(9000, ''),
    OtherImage: new BinaryField(5000, '')
  });
  const extract = vi.spyOn(ExifTool.prototype, 'extractBinaryTag').mockImplementation(async (_, __, dest) => {
    await sharp({ create: { width: 1200, height: 600, channels: 3, background: 'blue' } }).jpeg().toFile(dest);
  });
  await service.processFile(file);
  expect(extract.mock.calls.map(([tag]) => tag)).toEqual(['PreviewImage']);
});

it('discards a truncated preview even if its header is readable', async () => {
  await sample(1600);
  const extract = vi.spyOn(ExifTool.prototype, 'extractBinaryTag').mockImplementation(async (_, __, dest) => {
    const jpeg = await fs.readFile(path.join(dir, 'preview.jpg'));
    await fs.writeFile(dest, jpeg.subarray(0, jpeg.length / 2));
  });
  const result = await service.processFile(file);
  expect(result.processing?.variants).toEqual([]);
  await expect(fs.stat(extract.mock.calls[0][2])).rejects.toMatchObject({ code: 'ENOENT' });
});

it('does not report success when the reader itself fails', async () => {
  vi.spyOn(ExifTool.prototype, 'read').mockRejectedValue(new Error('Perl unavailable'));
  await expect(service.processFile(file)).rejects.toThrow('Perl unavailable');
});
