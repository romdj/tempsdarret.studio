import { model, Schema } from 'mongoose';
import { z } from 'zod';
import type { EventHandler } from '@tempsdarret/shared/messaging';

const Shoot = model('FileShoot', new Schema({
  _id: { type: String, required: true },
  title: String,
  language: String,
  isDelivered: { type: Boolean, required: true },
  // Only the id of a deleted shoot is kept, so a late event cannot bring it back
  deleted: Boolean,
  // Set until the photos of a deleted shoot are off the disk
  needsCleanup: Boolean
}, { versionKey: false }));

/**
 * Photos of the public site that belong to no client are uploaded under this
 * name. It is not a shoot: it has no client, and nobody is emailed about it.
 */
export const WEBSITE = 'website';

export const shootExists = async (shootId: string): Promise<boolean> =>
  shootId === WEBSITE || typeof shootId === 'string' && await Shoot.exists({ _id: shootId, deleted: { $ne: true } }) !== null;

export const isDelivered = async (shootId: string): Promise<boolean> =>
  await Shoot.exists({ _id: shootId, isDelivered: true, deleted: { $ne: true } }) !== null;

export const isDeleted = async (shootId: string): Promise<boolean> =>
  await Shoot.exists({ _id: shootId, deleted: true }) !== null;

export const findShootToClean = async (): Promise<string | undefined> =>
  (await Shoot.findOne({ needsCleanup: true }).select('_id'))?._id;

export const markCleaned = async (shootId: string): Promise<void> => {
  await Shoot.updateOne({ _id: shootId }, { $unset: { needsCleanup: 1, title: 1, language: 1 } });
};

export const shootTitle = async (shootId: string): Promise<string | undefined> =>
  (await Shoot.findById(shootId))?.title ?? undefined;

export const shootLanguage = async (shootId: string): Promise<string | undefined> =>
  (await Shoot.findById(shootId))?.language ?? undefined;

const shootEvent = z.object({
  shootId: z.string().min(1),
  title: z.string().optional(),
  language: z.string().optional()
});

export const shootEventHandlers = {
  'shoot.created': async (event): Promise<void> => {
    const { shootId, ...details } = shootEvent.parse(event);
    await Shoot.updateOne({ _id: shootId }, { $setOnInsert: { isDelivered: false }, $set: details }, { upsert: true });
  },
  'shoot.delivered': async (event): Promise<void> => {
    const { shootId, ...details } = shootEvent.parse(event);
    await Shoot.updateOne({ _id: shootId }, { $set: { isDelivered: true, ...details } }, { upsert: true });
  },
  // Closes the gallery at once. ShootCleanup then deletes the files.
  'shoot.deleted': async (event): Promise<void> => {
    const { shootId } = shootEvent.parse(event);
    await Shoot.updateOne(
      { _id: shootId },
      { $set: { isDelivered: false, deleted: true, needsCleanup: true }, $unset: { title: 1, language: 1 } },
      { upsert: true }
    );
  }
} satisfies Record<string, EventHandler>;
