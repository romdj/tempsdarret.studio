import { Shoot } from '@tempsdarret/shared/schemas/shoot.schema';
import { EventPublisherPort } from '../../shared/messaging';
import { ShootDeliveredPayload, SHOOT_EVENT_TYPES } from '../../shared/contracts/shoots.events';
import { generateEventId } from '../../shared/utils/id';

export class ShootDeliveredPublisher {
  constructor(private readonly eventPublisher: EventPublisherPort) {}

  async publish(shoot: Shoot, totalPhotos: number): Promise<void> {
    const now = new Date().toISOString();
    const event: ShootDeliveredPayload = {
      eventId: generateEventId(),
      timestamp: now,
      version: '1.0.0',
      source: 'shoot-service',
      eventType: SHOOT_EVENT_TYPES.DELIVERED,
      data: {
        shootId: shoot.id,
        studioId: shoot.studioId,
        title: shoot.title,
        clientEmail: shoot.clientEmail,
        totalPhotos,
        deliveredAt: now
      }
    };
    await this.eventPublisher.publish('shoots', event, shoot.id);
  }
}
