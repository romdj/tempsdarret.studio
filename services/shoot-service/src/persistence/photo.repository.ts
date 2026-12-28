import { GalleryPhoto, PhotoModel, StoredPhoto } from '../shared/contracts/photos.mongoose';
import { ShootModel } from '../shared/contracts/shoots.mongoose';

export class PhotoRepository {
  /**
   * Adds a photo, or refreshes it without losing the client's favourite. Does
   * nothing when the shoot was deleted while the photo was being processed.
   */
  async save(photo: Omit<GalleryPhoto, 'isFavourite'>, isRaw: boolean): Promise<void> {
    if (!await ShootModel.exists({ id: photo.shootId })) {
      return;
    }
    const stem = photo.filename.replace(/\.[^.]+$/, '').toLowerCase();
    await PhotoModel.updateOne({ id: photo.id }, { $set: { ...photo, stem, isRaw } }, { upsert: true });
  }

  async remove(photoId: string): Promise<void> {
    await PhotoModel.deleteOne({ id: photoId });
  }

  async removeByShoot(shootId: string): Promise<void> {
    await PhotoModel.deleteMany({ shootId });
  }

  async findByShoot(shootId: string): Promise<GalleryPhoto[]> {
    const photos = await PhotoModel
      .find({ shootId })
      .sort({ filename: 1, id: 1 })
      // Cameras count DSC_9 then DSC_10
      .collation({ locale: 'en', numericOrdering: true })
      .select('-_id id shootId filename width height isFavourite stem isRaw')
      .lean<StoredPhoto[]>();
    const names = new Set(photos.filter(photo => !photo.isRaw).map(photo => photo.stem));
    return photos
      .filter(photo => !photo.isRaw || !names.has(photo.stem))
      .map(({ stem: _stem, isRaw: _raw, ...photo }) => photo);
  }

  async countByShoot(shootId: string): Promise<number> {
    return (await this.findByShoot(shootId)).length;
  }

  /** Returns false when the shoot has no such photo. */
  async setFavourite(shootId: string, photoId: string, isFavourite: boolean): Promise<boolean> {
    const photo = await PhotoModel.findOne({ id: photoId, shootId }).select('isRaw stem').lean();
    if (!photo || (photo.isRaw && await PhotoModel.exists({ shootId, stem: photo.stem, isRaw: false }))) {
      return false;
    }
    const result = await PhotoModel.updateOne({ id: photoId, shootId }, { isFavourite });
    return result.matchedCount > 0;
  }
}
