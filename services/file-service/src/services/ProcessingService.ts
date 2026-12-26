/**
 * Processing Service
 * Makes the web sizes of uploaded photos and reads their metadata
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { ExifParserFactory } from 'ts-exif-parser';
import { FileModel, VARIANT_RESOLUTIONS, VariantResolution } from '../shared/contracts/files.api.js';
import { StorageService } from './StorageService.js';
import { FileMetadataDTO } from '../shared/contracts/files.dto.js';

export interface ProcessingConfig {
  enableMetadataExtraction: boolean;
  maxProcessingTimeMs: number;
}

// Longest side and JPEG quality of each web size (file-service.md)
const VARIANT_SPECS: Record<VariantResolution, { size: number; quality: number }> = {
  high: { size: 2400, quality: 85 },
  medium: { size: 1200, quality: 80 },
  thumb: { size: 400, quality: 70 },
};

export class ProcessingService {
  constructor(
    private readonly config: ProcessingConfig,
    private readonly storageService: StorageService
  ) {}

  /**
   * Make the web sizes of a photo and read its metadata. Throws when a JPEG or
   * PNG cannot be read. RAW files keep only their original: sharp cannot decode
   * them.
   */
  async processFile(file: FileModel): Promise<FileMetadataDTO> {
    const startTime = Date.now();
    const isImage = file.type === 'jpeg' || file.type === 'png';

    const display = isImage ? await this.generateVariants(file) : undefined;
    const extracted = isImage && this.config.enableMetadataExtraction
      ? await this.extractMetadata(file.storagePath)
      : {};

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

  /**
   * Write every web size next to the original, upright and never enlarged.
   * Returns the dimensions of the largest one, so a page can reserve its space.
   */
  private async generateVariants(file: FileModel): Promise<{ width: number; height: number }> {
    const display = { width: 0, height: 0 };
    const inputPath = this.storageService.resolvePath(file.storagePath);

    for (const resolution of VARIANT_RESOLUTIONS) {
      const { size, quality } = VARIANT_SPECS[resolution];
      const outputPath = this.storageService.resolvePath(
        this.storageService.variantPath(file.id, resolution)
      );
      await fs.mkdir(path.dirname(outputPath), { recursive: true });
      const { width, height } = await sharp(inputPath)
        .rotate() // apply the camera's orientation flag before it is dropped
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
