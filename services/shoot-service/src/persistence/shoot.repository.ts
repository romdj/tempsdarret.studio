import { ShootModel, IShootDocument } from '../shared/contracts/shoots.mongoose';
import {
  CreateShootRequest,
  Shoot,
  UpdateShootRequest,
  ShootQuery
} from '@tempsdarret/shared/schemas/shoot.schema';
import type { ShootEvent } from '../shared/contracts/shoots.events';

export class ShootRepository {
  /** Saves the shoot and its first event in one step. */
  async create(shoot: CreateShootRequest & { id: string; createdAt: Date }, event: ShootEvent): Promise<IShootDocument> {
    return await new ShootModel({ ...shoot, status: 'planned', pendingEvents: [event] }).save();
  }

  async findById(shootId: string): Promise<IShootDocument | null> {
    return await ShootModel.findOne({ id: shootId }).exec();
  }

  async findByReference(reference: string): Promise<IShootDocument | null> {
    return await ShootModel.findOne({ reference }).exec();
  }

  /**
   * Saves a change and its events in one step, unless someone else changed the
   * client or the status since `previous` was read. Returns null in that case.
   */
  async update(
    previous: Pick<Shoot, 'id' | 'clientEmail' | 'status'>, changes: UpdateShootRequest, events: ShootEvent[]
  ): Promise<IShootDocument | null> {
    const { id, clientEmail, status } = previous;
    return await ShootModel.findOneAndUpdate(
      { id, clientEmail, status },
      { $set: changes, ...(events.length > 0 && { $push: { pendingEvents: { $each: events } } }) },
      { new: true }
    ).exec();
  }

  async pendingEvents(shootId: string): Promise<ShootEvent[]> {
    const shoot = await ShootModel.findOne({ id: shootId }).select('pendingEvents').lean<{ pendingEvents?: ShootEvent[] }>();
    return shoot?.pendingEvents ?? [];
  }

  async withPendingEvents(): Promise<string[]> {
    return ShootModel.distinct('id', { 'pendingEvents.eventId': { $exists: true } });
  }

  async forgetEvent(shootId: string, eventId: string): Promise<void> {
    await ShootModel.updateOne({ id: shootId }, { $pull: { pendingEvents: { eventId } } }, { timestamps: false });
  }

  async findMany(
    query: ShootQuery,
    onlyIds?: string[]
  ): Promise<{ shoots: IShootDocument[]; total: number }> {
    // Build MongoDB filter
    const filter = {
      ...(onlyIds && { id: { $in: onlyIds } }),
      ...(query.photographerId && { photographerId: query.photographerId }),
      ...(query.clientEmail && { clientEmail: query.clientEmail }),
      ...(query.status && { status: query.status }),
      ...((query.fromDate ?? query.toDate) && {
        scheduledDate: {
          ...(query.fromDate && { $gte: query.fromDate }),
          ...(query.toDate && { $lte: query.toDate })
        }
      })
    };

    // Calculate pagination
    const skip = ((query.page ?? 1) - 1) * (query.limit ?? 20);

    // Execute queries in parallel
    const [shoots, total] = await Promise.all([
      ShootModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(query.limit ?? 20)
        .exec(),
      ShootModel.countDocuments(filter).exec()
    ]);

    return { shoots, total };
  }

  async deleteById(shootId: string): Promise<boolean> {
    const result = await ShootModel.deleteOne({ id: shootId }).exec();
    return result.deletedCount > 0;
  }
}