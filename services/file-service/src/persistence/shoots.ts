/** Which studio a shoot belongs to and whether it is delivered, learned from the shoot-service. */

import mongoose, { Schema } from 'mongoose';
import { z } from 'zod';
import type { EventHandler } from '@tempsdarret/shared/messaging';

interface ShootRecord {
  _id: string;
  studioId: string;
  isDelivered: boolean;
}

const shootSchema = new Schema<ShootRecord>({
  _id: { type: String, required: true },
  studioId: { type: String, required: true },
  isDelivered: { type: Boolean, required: true }
});

const ShootModel =
  (mongoose.models.FileShoot as mongoose.Model<ShootRecord> | undefined) ??
  mongoose.model<ShootRecord>('FileShoot', shootSchema);

export interface Shoot {
  id: string;
  studioId: string;
  isDelivered: boolean;
}

export const findShoot = async (shootId: string): Promise<Shoot | null> => {
  if (typeof shootId !== 'string' || !shootId) {
    return null;
  }
  const shoot = await ShootModel.findById(shootId).lean();
  return shoot && { id: shoot._id, studioId: shoot.studioId, isDelivered: shoot.isDelivered };
};

const shootEvent = z.object({ shootId: z.string().min(1), studioId: z.string().min(1) });

export const shootEventHandlers = {
  'shoot.created': async (event): Promise<void> => {
    const { shootId, studioId } = shootEvent.parse(event);
    await ShootModel.updateOne(
      { _id: shootId, studioId }, { $setOnInsert: { isDelivered: false } }, { upsert: true }
    );
  },
  'shoot.delivered': async (event): Promise<void> => {
    const { shootId, studioId } = shootEvent.parse(event);
    await ShootModel.updateOne(
      { _id: shootId, studioId }, { $set: { isDelivered: true } }, { upsert: true }
    );
  }
} satisfies Record<string, EventHandler>;
