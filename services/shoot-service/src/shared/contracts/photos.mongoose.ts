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

const photoSchema = new Schema<GalleryPhoto>({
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

export const PhotoModel = model<GalleryPhoto>('Photo', photoSchema);
