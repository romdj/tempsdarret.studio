import { ShootRepository } from '../persistence/shoot.repository';
import { PhotoRepository } from '../persistence/photo.repository';
import { PendingEvents } from '../events/pending-events';
import { shootClientChanged, shootCreated, shootDeleted, shootDelivered } from '../events/shoot-events';
import { removeGuestsOf } from '../persistence/guests';
import type { ShootEvent } from '../shared/contracts/shoots.events';
import type { EventPublisherPort } from '../shared/messaging';
import { generateShootId } from '../shared/utils/id';
import {
  CreateShootRequestSchema,
  UpdateShootRequestSchema,
  ShootQuerySchema,
  type CreateShootRequest,
  type UpdateShootRequest,
  type ShootQuery,
  type Shoot
} from '@tempsdarret/shared/schemas/shoot.schema';

const MAX_ATTEMPTS = 5;

const isOpen = ({ status }: Shoot): boolean => status === 'delivered' || status === 'archived';

export class ShootService {
  private readonly pendingEvents: PendingEvents;

  constructor(
    private readonly shootRepository: ShootRepository,
    private readonly photoRepository: PhotoRepository,
    private readonly eventPublisher: EventPublisherPort
  ) {
    this.pendingEvents = new PendingEvents(shootRepository, eventPublisher);
  }

  /** Publishes what a crash or a failure left behind. Returns how to stop. */
  startPublishing(): () => Promise<void> {
    return this.pendingEvents.start();
  }

  async createShoot(shootData: CreateShootRequest): Promise<Shoot> {
    // Validate input data
    const validatedData = CreateShootRequestSchema.parse(shootData);

    // The event triggers the invitation, so it is saved with the shoot
    const shoot = { id: generateShootId(), createdAt: new Date(), ...validatedData };
    const savedShoot = await this.shootRepository.create(shoot, shootCreated({ ...shoot, status: 'planned' }));
    await this.pendingEvents.publish(shoot.id);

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

    // Changed meanwhile, for example by a double click? Then look again
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const previous = await this.getShoot(shootId);
      if (!previous) {
        return null;
      }
      const events = await this.announcements(previous, validatedData);
      const updated = await this.shootRepository.update(previous, validatedData, events);
      if (updated) {
        await this.pendingEvents.publish(shootId);
        return updated.toJSON() as unknown as Shoot;
      }
    }
    throw new Error(`Shoot ${shootId} keeps changing`);
  }

  /** Who has to be emailed, or lose access, because of a change. */
  private async announcements(previous: Shoot, changes: UpdateShootRequest): Promise<ShootEvent[]> {
    const shoot = { ...previous, ...changes };
    const isNewClient = shoot.clientEmail !== previous.clientEmail;
    // Only the change to delivered opens the gallery and emails the client
    const isDelivery = shoot.status === 'delivered' && previous.status !== 'delivered';
    if (!isNewClient && !isDelivery) {
      return [];
    }
    const totalPhotos = await this.photoRepository.countByShoot(shoot.id);
    return [
      ...(isNewClient ? [shootClientChanged(shoot, previous.clientEmail, isOpen(previous), totalPhotos)] : []),
      ...(isDelivery ? [shootDelivered(shoot, totalPhotos)] : [])
    ];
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
    await this.eventPublisher.publish('shoots', shootDeleted(shootId), shootId);
    await this.photoRepository.removeByShoot(shootId);
    await removeGuestsOf(shootId);
    return await this.shootRepository.deleteById(shootId);
  }
}