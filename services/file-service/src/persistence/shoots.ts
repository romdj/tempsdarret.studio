import { model, Schema } from 'mongoose';
import { z } from 'zod';
import type { EventHandler } from '@tempsdarret/shared/messaging';

const Shoot = model('FileShoot', new Schema({
  _id: { type: String, required: true },
  title: String,
  language: String,
  isDelivered: { type: Boolean, required: true }
}, { versionKey: false }));

export const shootExists = async (shootId: string): Promise<boolean> =>
  typeof shootId === 'string' && await Shoot.exists({ _id: shootId }) !== null;

export const isDelivered = async (shootId: string): Promise<boolean> =>
  await Shoot.exists({ _id: shootId, isDelivered: true }) !== null;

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
  }
} satisfies Record<string, EventHandler>;
