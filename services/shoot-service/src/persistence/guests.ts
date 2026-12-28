import mongoose, { Schema } from 'mongoose';
import { z } from 'zod';
import type { EventHandler } from '@tempsdarret/shared/messaging';
import { ShootModel } from '../shared/contracts/shoots.mongoose';

/**
 * Who may view a shoot as a guest, learned from the invitation-service. Looked
 * up on each request, so removing a guest works even while they are signed in.
 */
interface Guest { shootId: string; email: string }

const guestSchema = new Schema<Guest>({
  shootId: { type: String, required: true },
  email: { type: String, required: true }
});
guestSchema.index({ shootId: 1, email: 1 }, { unique: true });

const GuestModel =
  (mongoose.models['Guest'] as mongoose.Model<Guest> | undefined) ??
  mongoose.model<Guest>('Guest', guestSchema);

export const isGuest = async (shootId: string, email: string): Promise<boolean> =>
  await GuestModel.exists({ shootId, email }) !== null;

export const guestShootIds = async (email: string): Promise<string[]> =>
  (await GuestModel.find({ email }).select('shootId').lean()).map(({ shootId }) => shootId);

export const removeGuestsOf = async (shootId: string): Promise<void> => {
  await GuestModel.deleteMany({ shootId });
};

const guestOf = (event: Record<string, unknown>): Guest => {
  const { shootId, guestEmail } = z.object({ shootId: z.string(), guestEmail: z.string() }).parse(event);
  return { shootId, email: guestEmail };
};

export const guestEventHandlers = {
  'guest.invited': async (event) => {
    const guest = guestOf(event);
    // The shoot may have been deleted while this event was on its way
    if (await ShootModel.exists({ id: guest.shootId })) {
      await GuestModel.updateOne(guest, guest, { upsert: true });
    }
  },
  'guest.removed': async (event) => {
    await GuestModel.deleteOne(guestOf(event));
  }
} satisfies Record<string, EventHandler>;
