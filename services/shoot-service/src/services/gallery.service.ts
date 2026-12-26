import { z } from 'zod';
import { Shoot } from '@tempsdarret/shared/schemas/shoot.schema';
import { PhotoRepository } from '../persistence/photo.repository';
import { GalleryPhoto } from '../shared/contracts/photos.mongoose';

export const fileProcessedEventSchema = z.object({
  fileId: z.string(),
  shootId: z.string(),
  filename: z.string(),
  processingStatus: z.enum(['pending', 'processing', 'completed', 'failed']),
  // Only photos that got web versions have dimensions
  width: z.number().optional(),
  height: z.number().optional()
});
export type FileProcessedEvent = z.infer<typeof fileProcessedEventSchema>;

export interface Gallery {
  shoot: Pick<Shoot, 'id' | 'title' | 'status' | 'scheduledDate' | 'location'>;
  photos: GalleryPhoto[];
}

/**
 * The client's gallery. Photos are learned from file-service events, so showing
 * a gallery never waits on another service.
 */
export class GalleryService {
  constructor(private readonly photoRepository: PhotoRepository) {}

  async handleFileProcessed(event: FileProcessedEvent): Promise<void> {
    const { fileId, shootId, filename, processingStatus, width, height } = event;
    if (processingStatus !== 'completed' || width === undefined || height === undefined) {
      return;
    }
    await this.photoRepository.save({ id: fileId, shootId, filename, width, height });
  }

  async handleFileDeleted(fileId: string): Promise<void> {
    await this.photoRepository.remove(fileId);
  }

  async getGallery(shoot: Shoot): Promise<Gallery> {
    const { id, title, status, scheduledDate, location } = shoot;
    return {
      shoot: {
        id,
        title,
        status,
        ...(scheduledDate && { scheduledDate }),
        ...(location !== undefined && { location })
      },
      photos: await this.photoRepository.findByShoot(id)
    };
  }

  async setFavourite(shootId: string, photoId: string, isFavourite: boolean): Promise<boolean> {
    return this.photoRepository.setFavourite(shootId, photoId, isFavourite);
  }
}
