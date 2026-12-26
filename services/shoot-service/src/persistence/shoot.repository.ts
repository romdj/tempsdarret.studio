import { ShootModel, IShootDocument } from '../shared/contracts/shoots.mongoose';
import {
  CreateShootRequest,
  UpdateShootRequest,
  ShootQuery
} from '@tempsdarret/shared/schemas/shoot.schema';
import { generateShootId } from '../shared/utils/id';

export type ShootScope = { studioId: string } | { shootIds: string[] };

export class ShootRepository {
  async create(shootData: CreateShootRequest & { studioId: string }): Promise<IShootDocument> {
    const shootDoc = new ShootModel({
      id: generateShootId(),
      ...shootData,
      status: 'planned'
    });

    return await shootDoc.save();
  }

  async findById(shootId: string, studioId?: string): Promise<IShootDocument | null> {
    return await ShootModel.findOne({ id: shootId, ...(studioId !== undefined && { studioId }) }).exec();
  }

  async findByReference(reference: string): Promise<IShootDocument | null> {
    return await ShootModel.findOne({ reference }).exec();
  }

  async updateById(studioId: string, shootId: string, updateData: UpdateShootRequest): Promise<IShootDocument | null> {
    return await ShootModel.findOneAndUpdate(
      { id: shootId, studioId },
      updateData,
      { new: true }
    ).exec();
  }

  async findMany(
    query: ShootQuery,
    scope: ShootScope
  ): Promise<{ shoots: IShootDocument[]; total: number }> {
    // Build MongoDB filter
    const filter = {
      ...('shootIds' in scope ? { id: { $in: scope.shootIds } } : { studioId: scope.studioId }),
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

  async deleteById(studioId: string, shootId: string): Promise<boolean> {
    const result = await ShootModel.deleteOne({ id: shootId, studioId }).exec();
    return result.deletedCount > 0;
  }
}