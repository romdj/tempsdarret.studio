/**
 * File Service Configuration
 * Environment-based configuration following ADR-026/027 requirements
 */

import { getServiceConfig } from '@tempsdarret/shared/config';

export interface FileServiceConfig {
  port: number;
  mongoUrl: string;
  kafkaBrokers: string[];
  storage: {
    basePath: string;
    chunkSize: number;
    largeFileThreshold: number;
    chunkTTLHours: number;
  };
  processing: {
    enableMetadataExtraction: boolean;
    maxProcessingTimeMs: number;
  };
  archive: {
    basePath: string;
    maxArchiveSize: number;
    defaultExpirationDays: number;
    compressionLevel: number;
  };
}

// Port, database and brokers come from the shared service registry, like every
// other service, so docker-compose settings apply here too.
const service = getServiceConfig('file-service');
const storageRoot = process.env.STORAGE_PATH ?? '/data';

export const config: FileServiceConfig = {
  port: service.port,
  mongoUrl: service.mongoUri,
  kafkaBrokers: service.kafkaBrokers,

  // Storage configuration per ADR-027
  storage: {
    basePath: process.env.STORAGE_BASE_PATH ?? `${storageRoot}/files`,
    chunkSize: parseInt(process.env.CHUNK_SIZE ?? '261120'), // 255KB (GridFS default)
    largeFileThreshold: parseInt(process.env.LARGE_FILE_THRESHOLD ?? '26214400'), // 25MB
    chunkTTLHours: parseInt(process.env.CHUNK_TTL_HOURS ?? '24'), // 24 hours
  },

  // Processing configuration
  processing: {
    enableMetadataExtraction: process.env.ENABLE_METADATA_EXTRACTION !== 'false',
    maxProcessingTimeMs: parseInt(process.env.MAX_PROCESSING_TIME_MS ?? '30000'), // 30 seconds
  },

  // Archive configuration
  archive: {
    basePath: process.env.ARCHIVE_BASE_PATH ?? storageRoot,
    maxArchiveSize: parseInt(process.env.MAX_ARCHIVE_SIZE ?? '53687091200'), // 50GB
    defaultExpirationDays: parseInt(process.env.ARCHIVE_EXPIRATION_DAYS ?? '7'),
    compressionLevel: parseInt(process.env.COMPRESSION_LEVEL ?? '6'),
  },
};

export default config;