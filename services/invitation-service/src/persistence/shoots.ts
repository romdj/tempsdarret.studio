import { model, Schema } from 'mongoose';

const Shoot = model('InvitationShoot', new Schema({
  _id: { type: String, required: true },
  title: String,
  language: String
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
  const shoot = await Shoot.findById(shootId).lean();
  return shoot && { shootId, title: shoot.title ?? undefined, language: shoot.language ?? undefined };
}
