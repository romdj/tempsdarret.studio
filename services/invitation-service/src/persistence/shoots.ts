import { model, Schema } from 'mongoose';

const Shoot = model('InvitationShoot', new Schema({
  _id: { type: String, required: true },
  title: String
}, { versionKey: false }));

interface ShootDetails {
  shootId: string;
  title?: string;
}

export async function rememberShoot({ shootId, title }: ShootDetails): Promise<void> {
  await Shoot.updateOne({ _id: shootId }, { $set: { title } }, { upsert: true });
}

export async function findShoot(shootId: string): Promise<ShootDetails | null> {
  const shoot = await Shoot.findById(shootId).lean();
  return shoot && { shootId, title: shoot.title ?? undefined };
}
