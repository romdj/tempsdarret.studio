import { ShootRepository } from '../persistence/shoot.repository';
import { PhotoRepository } from '../persistence/photo.repository';
import { ShootCreatedPublisher } from '../events/publishers/shoot-created.publisher';
import { ShootDeliveredPublisher } from '../events/publishers/shoot-delivered.publisher';
import { ShootDeletedPublisher } from '../events/publishers/shoot-deleted.publisher';
import { removeGuestsOf } from '../persistence/guests';
import {
  CreateShootRequestSchema,
  UpdateShootRequestSchema,
  ShootQuerySchema,
  type CreateShootRequest,
  type UpdateShootRequest,
  type ShootQuery,
  type Shoot
} from '@tempsdarret/shared/schemas/shoot.schema';

export class ShootService {
  constructor(
    private readonly shootRepository: ShootRepository,
    private readonly shootCreatedPublisher: ShootCreatedPublisher,
    private readonly shootDeliveredPublisher: ShootDeliveredPublisher,
    private readonly photoRepository: PhotoRepository,
    private readonly shootDeletedPublisher: ShootDeletedPublisher
  ) {}

  async createShoot(shootData: CreateShootRequest): Promise<Shoot> {
    // Validate input data
    const validatedData = CreateShootRequestSchema.parse(shootData);

    // Save to database
    const savedShoot = await this.shootRepository.create(validatedData);

    // Publish event (this triggers the invitation flow)
    await this.shootCreatedPublisher.publish(savedShoot);

    // Mongoose 8.24's .toJSON() typing no longer structurally overlaps our
    // schema-derived type closely enough for a direct `as` cast (typings-only
    // change from the 8.17->8.24 dependency bump, not a runtime one — see
    // portfolio-service/src/services/portfolio.service.ts for the same fix).
    return savedShoot.toJSON() as unknown as Shoot;
  }

  async getShoot(shootId: string): Promise<Shoot | null> {
    const shoot = await this.shootRepository.findById(shootId);
    return shoot ? shoot.toJSON() as unknown as Shoot : null;
  }

  async updateShoot(shootId: string, updateData: UpdateShootRequest): Promise<Shoot | null> {
    // Validate update data
    const validatedData = UpdateShootRequestSchema.parse(updateData);

    const previous = await this.shootRepository.findById(shootId);
    const updatedShoot = await this.shootRepository.updateById(shootId, validatedData);
    if (!updatedShoot) {
      return null;
    }

    const shoot = updatedShoot.toJSON() as unknown as Shoot;
    // Only the change to delivered opens the gallery and emails the client
    if (shoot.status === 'delivered' && previous?.status !== 'delivered') {
      const totalPhotos = await this.photoRepository.countByShoot(shootId);
      await this.shootDeliveredPublisher.publish(shoot, totalPhotos);
    }
    return shoot;
  }

  async listShoots(query: ShootQuery, onlyIds?: string[]): Promise<{
    shoots: Shoot[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    // Validate query parameters (also resolves paging defaults)
    const validatedQuery = ShootQuerySchema.parse(query);

    const { shoots, total } = await this.shootRepository.findMany(validatedQuery, onlyIds);

    return {
      shoots: shoots.map(shoot => shoot.toJSON() as unknown as Shoot),
      total,
      page: validatedQuery.page,
      limit: validatedQuery.limit,
      totalPages: Math.ceil(total / validatedQuery.limit)
    };
  }

  /** Deletes a shoot. The other services delete their part when they learn of it. */
  async deleteShoot(shootId: string): Promise<boolean> {
    if (!await this.shootRepository.findById(shootId)) {
      return false;
    }
    // The shoot itself goes last, so after a failure it is listed and can be deleted again
    await this.shootDeletedPublisher.publish(shootId);
    await this.photoRepository.removeByShoot(shootId);
    await removeGuestsOf(shootId);
    return await this.shootRepository.deleteById(shootId);
  }
}