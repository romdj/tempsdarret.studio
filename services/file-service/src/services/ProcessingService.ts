/**
 * Processing Service
 * Makes the web sizes of uploaded photos and reads their metadata
 */

import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { BinaryField, ExifTool, type Tags } from 'exiftool-vendored';
import sharp, { type Sharp } from 'sharp';
import { ExifParserFactory } from 'ts-exif-parser';
import { FileModel, VARIANT_RESOLUTIONS, VariantResolution } from '../shared/contracts/files.api.js';
import { StorageService } from './StorageService.js';
import { FileMetadataDTO } from '../shared/contracts/files.dto.js';

export interface ProcessingConfig {
  concurrency: number;
  enableMetadataExtraction: boolean;
  maxProcessingTimeMs: number;
}

// Longest side and JPEG quality of each web size (file-service.md)
const VARIANT_SPECS: Record<VariantResolution, { size: number; quality: number }> = {
  high: { size: 2400, quality: 85 },
  medium: { size: 1200, quality: 80 },
  thumb: { size: 400, quality: 70 },
};

const previewTags = new Set([
  'JpgFromRaw', 'PreviewImage', 'OtherImage', 'ThumbnailImage', 'PhotoshopThumbnail',
  'PreviewJpeg', 'IDCPreviewImage', 'ZoomedPreviewImage'
]);

export class ProcessingService {
  constructor(
    private readonly config: ProcessingConfig,
    private readonly storageService: StorageService
  ) {}

  private tool?: ExifTool;

  async close(): Promise<void> {
    await this.tool?.end();
  }

  async processFile(file: FileModel): Promise<FileMetadataDTO> {
    const startTime = Date.now();
    const input = this.storageService.resolvePath(file.storagePath);
    let display;
    let extracted: FileMetadataDTO = {};
    if (file.type === 'raw') {
      const tool = this.tool ??= new ExifTool({ maxProcs: this.config.concurrency, ignoreShebang: true });
      const tags = await tool.read(input, { readArgs: ['-n'] });
      display = await this.rawVariants(file, input, tool, tags);
      if (this.config.enableMetadataExtraction) {extracted = rawMetadata(tags);}
    } else if (file.type === 'jpeg' || file.type === 'png') {
      display = await this.generateVariants(file, sharp(input).rotate());
      if (this.config.enableMetadataExtraction) {extracted = await this.extractMetadata(file.storagePath);}
    }

    return {
      ...extracted,
      processing: {
        variants: display ? [...VARIANT_RESOLUTIONS] : [],
        ...(display && { display }),
        metadataExtracted: extracted.technical !== undefined,
        processingTime: Date.now() - startTime,
      },
    };
  }

  private async rawVariants(
    file: FileModel, input: string, tool: ExifTool, tags: Tags
  ): Promise<{ width: number; height: number } | undefined> {
    const previews = Object.entries(tags)
      .filter((entry): entry is [string, BinaryField] =>
        entry[1] instanceof BinaryField && previewTags.has(entry[0].replace(/\d+$/, '')))
      .sort((a, b) => b[1].bytes - a[1].bytes);

    for (const [tag] of previews) {
      const dir = await fs.mkdtemp(path.join(tmpdir(), 'raw-preview-'));
      const preview = path.join(dir, 'preview.jpg');
      try {
        const info = await tool.extractBinaryTag(tag, input, preview)
          .then(() => sharp(preview).metadata())
          .catch(() => undefined);
        if (info?.format !== 'jpeg' || Math.max(info.width, info.height) < 1000) {continue;}
        return await this.generateVariants(file, orient(sharp(preview), info.orientation ?? tags.Orientation));
      } catch (error) {
        // A truncated JPEG can have a readable header but fail during resize.
        if (!(error instanceof Error && /VipsJpeg|jpegload/i.test(error.message))) {throw error;}
        await this.storageService.deleteVariants(file.id);
      } finally {
        await fs.rm(dir, { recursive: true, force: true });
      }
    }
    return undefined;
  }

  /**
   * Write every web size next to the original, upright and never enlarged.
   * Returns the dimensions of the largest one, so a page can reserve its space.
   */
  private async generateVariants(file: FileModel, image: Sharp): Promise<{ width: number; height: number }> {
    const display = { width: 0, height: 0 };

    for (const resolution of VARIANT_RESOLUTIONS) {
      const { size, quality } = VARIANT_SPECS[resolution];
      const outputPath = this.storageService.resolvePath(
        this.storageService.variantPath(file.id, resolution)
      );
      await fs.mkdir(path.dirname(outputPath), { recursive: true });
      const { width, height } = await image.clone()
        .resize(size, size, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality, progressive: true })
        .toFile(outputPath);
      if (width > display.width) {
        Object.assign(display, { width, height });
      }
    }

    return display;
  }

  /**
   * Extract EXIF and technical metadata from image
   */
  async extractMetadata(storagePath: string): Promise<{
    exif?: FileMetadataDTO['exif'];
    technical?: FileMetadataDTO['technical'];
  }> {
    const inputPath = this.storageService.resolvePath(storagePath);
    
    try {
      const input = await fs.open(inputPath, 'r');
      const buffer = Buffer.alloc(1024 * 1024);
      let bytesRead;
      try {
        ({ bytesRead } = await input.read(buffer));
      } finally {
        await input.close();
      }
      
      // Extract EXIF data
      const parser = ExifParserFactory.create(buffer.subarray(0, bytesRead));
      const result = parser.parse();
      
      // Get image dimensions using Sharp
      const image = sharp(inputPath);
      const imageMetadata = await image.metadata();

      const exif: FileMetadataDTO['exif'] = {};
      const technical: FileMetadataDTO['technical'] = {
        width: imageMetadata.width,
        height: imageMetadata.height,
        colorSpace: imageMetadata.space,
        bitDepth: imageMetadata.depth ? parseInt(String(imageMetadata.depth), 10) : undefined,
      };

      // Parse EXIF tags
      if (result.tags) {
        const tags = result.tags;
        
        // Camera information
        if (tags.Make) {exif.camera = `${tags.Make} ${tags.Model ?? ''}`.trim();}
        if (tags.LensModel) {exif.lens = tags.LensModel;}
        
        // Technical settings
        if (tags.FocalLength) {exif.focalLength = tags.FocalLength;}
        if (tags.FNumber) {exif.aperture = `f/${tags.FNumber}`;}
        if (tags.ExposureTime) {
          exif.shutterSpeed = tags.ExposureTime > 1 
            ? `${tags.ExposureTime}s` 
            : `1/${Math.round(1/tags.ExposureTime)}s`;
        }
        if (tags.ISO) {exif.iso = tags.ISO;}
        
        // Date taken
        if (tags.DateTimeOriginal) {
          exif.dateTaken = new Date(tags.DateTimeOriginal * 1000).toISOString();
        }

        // GPS location
        if (tags.GPSLatitude && tags.GPSLongitude) {
          exif.gpsLocation = {
            latitude: tags.GPSLatitude,
            longitude: tags.GPSLongitude,
          };
        }
      }

      return { exif, technical };
      
    } catch (error) {
      // eslint-disable-next-line no-console
      console.warn(`Failed to extract metadata from ${storagePath}:`, error);
      return {};
    }
  }
}

function orient(image: Sharp, orientation?: number): Sharp {
  switch (orientation) {
    case 2: return image.flop();
    case 3: return image.rotate(180);
    case 4: return image.flip();
    case 5: return image.flip().rotate(90);
    case 6: return image.rotate(90);
    case 7: return image.flop().rotate(90);
    case 8: return image.rotate(270);
    default: return image;
  }
}

function rawMetadata(tags: Tags): FileMetadataDTO {
  const exif: FileMetadataDTO['exif'] = {};
  if (tags.Make || tags.Model) {exif.camera = [tags.Make, tags.Model].filter(Boolean).join(' ');}
  if (tags.LensModel) {exif.lens = tags.LensModel;}
  if (tags.FocalLength) {exif.focalLength = Number(tags.FocalLength);}
  if (tags.FNumber) {exif.aperture = `f/${tags.FNumber}`;}
  if (tags.ISO) {exif.iso = tags.ISO;}
  const seconds = Number(tags.ExposureTime);
  if (seconds) {exif.shutterSpeed = seconds > 1 ? `${seconds}s` : `1/${Math.round(1 / seconds)}s`;}
  if (typeof tags.DateTimeOriginal === 'object') {
    exif.dateTaken = tags.DateTimeOriginal.toDate().toISOString();
  }
  if (!Object.keys(exif).length && !tags.ImageWidth && !tags.ImageHeight) {return {};}
  return { exif, technical: { width: tags.ImageWidth, height: tags.ImageHeight } };
}
