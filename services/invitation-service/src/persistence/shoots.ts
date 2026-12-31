import { model, Schema } from 'mongoose';

const Shoot = model('InvitationShoot', new Schema({
  _id: { type: String, required: true },
  title: String,
  language: String,
  clientEmail: String,
  // Only the id of a deleted shoot is kept, so a late event cannot bring it back
  deleted: Boolean
}, { versionKey: false }));

interface ShootDetails {
  shootId: string;
  title?: string;
  language?: string;
  clientEmail?: string;
}

export async function rememberShoot({ shootId, title, language, clientEmail }: ShootDetails): Promise<void> {
  await Shoot.updateOne({ _id: shootId }, { $set: { title, language, clientEmail } }, { upsert: true });
}

export async function findShoot(shootId: string): Promise<ShootDetails | null> {
  const shoot = await Shoot.findOne({ _id: shootId, deleted: { $ne: true } }).lean();
  return shoot && {
    shootId,
    title: shoot.title ?? undefined,
    language: shoot.language ?? undefined,
    clientEmail: shoot.clientEmail ?? undefined
  };
}

export async function forgetShoot(shootId: string): Promise<void> {
  await Shoot.updateOne(
    { _id: shootId },
    { $set: { deleted: true }, $unset: { title: 1, language: 1, clientEmail: 1 } },
    { upsert: true }
  );
}

export async function isDeleted(shootId: string): Promise<boolean> {
  return await Shoot.exists({ _id: shootId, deleted: true }) !== null;
}
