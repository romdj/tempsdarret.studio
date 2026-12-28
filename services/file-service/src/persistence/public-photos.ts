import { model, Schema } from 'mongoose';
import { z } from 'zod';
import type { EventHandler } from '@tempsdarret/shared/messaging';

/** The photos of each published story, as portfolio-service last announced them. */
const PublicGallery = model('PublicGallery', new Schema({
  _id: { type: String, required: true },
  fileIds: { type: [String], index: true }
}, { versionKey: false }));

export const isPublicPhoto = async (fileId: string): Promise<boolean> =>
  await PublicGallery.exists({ fileIds: fileId }) !== null;

const publicPhotosEvent = z.object({ galleryId: z.string().min(1), fileIds: z.array(z.string()) });

export const portfolioEventHandlers = {
  'gallery.public-photos': async (event): Promise<void> => {
    const { galleryId, fileIds } = publicPhotosEvent.parse(event);
    if (fileIds.length === 0) {
      await PublicGallery.deleteOne({ _id: galleryId });
      return;
    }
    await PublicGallery.updateOne({ _id: galleryId }, { $set: { fileIds } }, { upsert: true });
  }
} satisfies Record<string, EventHandler>;
