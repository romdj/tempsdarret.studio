import mongoose, { Schema } from 'mongoose';

/** A photo that has web sizes, learned from file-service events. */
export interface KnownPhoto {
  _id: string;
  shootId: string;
  width: number;
  height: number;
}

const PhotoModel = mongoose.model<KnownPhoto>('KnownPhoto', new Schema<KnownPhoto>({
  _id: { type: String, required: true },
  shootId: { type: String, required: true, index: true },
  width: { type: Number, required: true },
  height: { type: Number, required: true }
}, { versionKey: false }));

export const savePhoto = async ({ _id, ...photo }: KnownPhoto): Promise<void> => {
  await PhotoModel.updateOne({ _id }, { $set: photo }, { upsert: true });
};

export const findPhotos = async (ids: string[]): Promise<Map<string, KnownPhoto>> => {
  const photos = await PhotoModel.find({ _id: { $in: ids } }).lean<KnownPhoto[]>();
  return new Map(photos.map((photo) => [photo._id, photo]));
};

export const photoIdsOfShoot = async (shootId: string): Promise<string[]> =>
  (await PhotoModel.find({ shootId }).select('_id').lean<KnownPhoto[]>()).map((photo) => photo._id);

export const removePhotos = async (ids: string[]): Promise<void> => {
  await PhotoModel.deleteMany({ _id: { $in: ids } });
};
