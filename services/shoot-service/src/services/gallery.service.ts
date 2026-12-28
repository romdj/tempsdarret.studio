import { z } from 'zod';
import { Shoot } from '@tempsdarret/shared/schemas/shoot.schema';
import { PhotoRepository } from '../persistence/photo.repository';
import { GalleryPhoto } from '../shared/contracts/photos.mongoose';

export const fileProcessedEventSchema = z.object({
  fileId: z.string(),
  shootId: z.string(),
  filename: z.string(),
  fileType: z.string().optional(),
  processingStatus: z.enum(['pending', 'processing', 'completed', 'failed']),
  // Only photos that got web versions have dimensions
  width: z.number().optional(),
  height: z.number().optional()
});
export type FileProcessedEvent = z.infer<typeof fileProcessedEventSchema>;

export type GalleryViewer = 'photographer' | 'client' | 'guest';

export interface Gallery {
  shoot: Pick<Shoot, 'id' | 'title' | 'status' | 'scheduledDate' | 'location'>;
  /** What the page may offer: only a client or the photographer has favourites. */
  viewer: GalleryViewer;
  photos: (Omit<GalleryPhoto, 'isFavourite'> & { isFavourite?: boolean })[];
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
    await this.photoRepository.save({ id: fileId, shootId, filename, width, height }, event.fileType === 'raw');
  }

  async handleFileDeleted(fileId: string): Promise<void> {
    await this.photoRepository.remove(fileId);
  }

  /** What anyone who may see the gallery may know about the shoot. */
  describe({ id, title, status, scheduledDate, location }: Shoot): Gallery['shoot'] {
    return {
      id,
      title,
      status,
      ...(scheduledDate && { scheduledDate }),
      ...(location !== undefined && { location })
    };
  }

  async getGallery(shoot: Shoot, viewer: GalleryViewer): Promise<Gallery> {
    const photos = await this.photoRepository.findByShoot(shoot.id);
    return {
      shoot: this.describe(shoot),
      viewer,
      // The client's picks are theirs: guests do not see them
      photos: viewer === 'guest'
        ? photos.map(({ isFavourite: _hidden, ...photo }) => photo)
        : photos
    };
  }

  async setFavourite(shootId: string, photoId: string, isFavourite: boolean): Promise<boolean> {
    return this.photoRepository.setFavourite(shootId, photoId, isFavourite);
  }
}
