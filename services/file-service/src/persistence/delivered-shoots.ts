/**
 * Which shoots have been delivered to their client, learned from the
 * shoot.delivered event of the shoot-service.
 */

import mongoose, { Schema } from 'mongoose';

const DeliveredShootModel =
  (mongoose.models.DeliveredShoot as mongoose.Model<{ _id: string }>) ??
  mongoose.model('DeliveredShoot', new Schema<{ _id: string }>({ _id: { type: String, required: true } }));

export const markDelivered = async (shootId: string): Promise<void> => {
  await DeliveredShootModel.updateOne({ _id: shootId }, {}, { upsert: true });
};

export const isDelivered = async (shootId: string): Promise<boolean> =>
  await DeliveredShootModel.exists({ _id: shootId }) !== null;
