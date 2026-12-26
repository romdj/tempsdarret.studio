import { model, Schema } from 'mongoose';

const Shoot = model('InvitationShoot', new Schema({
  _id: { type: String, required: true },
  studioId: { type: String, required: true },
  title: String
}, { versionKey: false }));

interface ShootDetails {
  shootId: string;
  studioId: string;
  title?: string;
}

export async function rememberShoot({ shootId, studioId, title }: ShootDetails): Promise<void> {
  await Shoot.updateOne(
    { _id: shootId, studioId },
    { $set: { title }, $setOnInsert: { studioId } },
    { upsert: true }
  );
}

export async function findShoot(id: string, studioId: string): Promise<ShootDetails | null> {
  const shoot = await Shoot.findOne({ _id: id, studioId }).lean();
  return shoot && { shootId: shoot._id, studioId: shoot.studioId, title: shoot.title ?? undefined };
}
