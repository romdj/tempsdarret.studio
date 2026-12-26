import { GalleryPhoto, PhotoModel } from '../shared/contracts/photos.mongoose';

export class PhotoRepository {
  /** Adds a photo, or refreshes it without losing the client's favourite. */
  async save(photo: Omit<GalleryPhoto, 'isFavourite'>): Promise<void> {
    await PhotoModel.updateOne({ id: photo.id }, { $set: photo }, { upsert: true });
  }

  async remove(photoId: string): Promise<void> {
    await PhotoModel.deleteOne({ id: photoId });
  }

  async findByShoot(shootId: string): Promise<GalleryPhoto[]> {
    return PhotoModel
      .find({ shootId })
      .sort({ filename: 1, id: 1 })
      // Cameras count DSC_9 then DSC_10
      .collation({ locale: 'en', numericOrdering: true })
      .select('-_id id shootId filename width height isFavourite')
      .lean<GalleryPhoto[]>();
  }

  async countByShoot(shootId: string): Promise<number> {
    return PhotoModel.countDocuments({ shootId });
  }

  /** Returns false when the shoot has no such photo. */
  async setFavourite(shootId: string, photoId: string, isFavourite: boolean): Promise<boolean> {
    const result = await PhotoModel.updateOne({ id: photoId, shootId }, { isFavourite });
    return result.matchedCount > 0;
  }
}
