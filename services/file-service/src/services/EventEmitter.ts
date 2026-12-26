/**
 * Event Emitter Service
 * Handles publishing file service events to Kafka/event system
 */

import { 
  FileUploadedData,
  FileProcessedData,
  FileDeletedData,
  ArchiveCreatedData,
  ArchiveReadyData,
  FILE_EVENT_TYPES
} from '../shared/contracts/files.events.js';
import type { EventPublisher } from '@tempsdarret/shared/messaging';
import { generateId } from '../shared/utils/id.js';

export class EventEmitter {
  private readonly producer: EventPublisher;
  private readonly serviceName = 'file-service';

  constructor(producer: EventPublisher) {
    this.producer = producer;
  }

  /**
   * Emit file uploaded event
   */
  async emitFileUploaded(data: FileUploadedData): Promise<void> {
    const event = {
      eventId: generateId(),
      eventType: FILE_EVENT_TYPES.UPLOADED,
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      source: this.serviceName,
      data,
    };

    await this.producer.publish('files', event, data.fileId);
  }

  /**
   * Emit file processed event
   */
  async emitFileProcessed(data: FileProcessedData): Promise<void> {
    const event = {
      eventId: generateId(),
      eventType: FILE_EVENT_TYPES.PROCESSED,
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      source: this.serviceName,
      data,
    };

    await this.producer.publish('files', event, data.fileId);
  }

  /**
   * Emit file deleted event
   */
  async emitFileDeleted(data: FileDeletedData): Promise<void> {
    const event = {
      eventId: generateId(),
      eventType: FILE_EVENT_TYPES.DELETED,
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      source: this.serviceName,
      data,
    };

    await this.producer.publish('files', event, data.fileId);
  }

  /**
   * Emit archive created event
   */
  async emitArchiveCreated(data: ArchiveCreatedData): Promise<void> {
    const event = {
      eventId: generateId(),
      eventType: FILE_EVENT_TYPES.ARCHIVE_CREATED,
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      source: this.serviceName,
      data,
    };

    await this.producer.publish('archives', event, data.archiveId);
  }

  /**
   * Emit archive ready event
   */
  async emitArchiveReady(data: ArchiveReadyData): Promise<void> {
    if (!data.requestedBy.length) {return;}
    const event = {
      eventId: generateId(),
      eventType: FILE_EVENT_TYPES.ARCHIVE_READY,
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      source: this.serviceName,
      data,
    };

    await this.producer.publish('archives', event, data.archiveId);
  }
}