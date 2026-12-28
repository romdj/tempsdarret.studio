import { model, Schema } from 'mongoose';

const Shoot = model('InvitationShoot', new Schema({
  _id: { type: String, required: true },
  title: String,
  language: String,
  // Only the id of a deleted shoot is kept, so a late event cannot bring it back
  deleted: Boolean
}, { versionKey: false }));

interface ShootDetails {
  shootId: string;
  title?: string;
  language?: string;
}

export async function rememberShoot({ shootId, title, language }: ShootDetails): Promise<void> {
  await Shoot.updateOne({ _id: shootId }, { $set: { title, language } }, { upsert: true });
}

export async function findShoot(shootId: string): Promise<ShootDetails | null> {
  const shoot = await Shoot.findOne({ _id: shootId, deleted: { $ne: true } }).lean();
  return shoot && { shootId, title: shoot.title ?? undefined, language: shoot.language ?? undefined };
}

export async function forgetShoot(shootId: string): Promise<void> {
  await Shoot.updateOne(
    { _id: shootId },
    { $set: { deleted: true }, $unset: { title: 1, language: 1 } },
    { upsert: true }
  );
}

export async function isDeleted(shootId: string): Promise<boolean> {
  return await Shoot.exists({ _id: shootId, deleted: true }) !== null;
}
