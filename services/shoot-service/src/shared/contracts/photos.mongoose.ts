import { Schema, model } from 'mongoose';

/** What the gallery needs to know about a photo; the file itself stays in file-service. */
export interface GalleryPhoto {
  id: string;
  shootId: string;
  filename: string;
  width: number;
  height: number;
  isFavourite: boolean;
}

export interface StoredPhoto extends GalleryPhoto {
  isRaw: boolean;
  stem: string;
}

const photoSchema = new Schema<StoredPhoto>({
  isRaw: { type: Boolean, required: true },
  stem: { type: String, required: true },
  // The file-service id, used to build image addresses
  id: { type: String, required: true, unique: true },
  shootId: { type: String, required: true },
  filename: { type: String, required: true },
  width: { type: Number, required: true },
  height: { type: Number, required: true },
  isFavourite: { type: Boolean, default: false }
}, { timestamps: true });

// The gallery is always read for one shoot, in shooting order
photoSchema.index({ shootId: 1, filename: 1 });

photoSchema.index({ shootId: 1, stem: 1, isRaw: 1 });

export const PhotoModel = model<StoredPhoto>('Photo', photoSchema);
