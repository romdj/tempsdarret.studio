import type { Shoot } from '@tempsdarret/shared/schemas/shoot.schema';
import {
  SHOOT_EVENT_TYPES,
  type BaseEvent,
  type ShootClientChangedPayload,
  type ShootCreatedPayload,
  type ShootDeletedPayload,
  type ShootDeliveredPayload
} from '../shared/contracts/shoots.events';
import { generateEventId } from '../shared/utils/id';

const envelope = (): Omit<BaseEvent, 'eventType'> => ({
  eventId: generateEventId(),
  timestamp: new Date().toISOString(),
  version: '1.0.0',
  source: 'shoot-service'
});

const place = ({ scheduledDate, location }: Partial<Shoot>): { scheduledDate?: string; location?: string } => ({
  ...(scheduledDate && { scheduledDate: scheduledDate.toISOString() }),
  ...(location && { location })
});

export const shootCreated = (shoot: Omit<Shoot, 'updatedAt'>): ShootCreatedPayload => ({
  ...envelope(),
  eventType: SHOOT_EVENT_TYPES.CREATED,
  data: {
    shootId: shoot.id,
    clientEmail: shoot.clientEmail,
    photographerId: shoot.photographerId,
    title: shoot.title,
    language: shoot.language,
    status: 'planned',
    createdAt: shoot.createdAt.toISOString(),
    ...place(shoot)
  }
});

export const shootDelivered = (shoot: Shoot, totalPhotos: number): ShootDeliveredPayload => ({
  ...envelope(),
  eventType: SHOOT_EVENT_TYPES.DELIVERED,
  data: {
    shootId: shoot.id,
    title: shoot.title,
    language: shoot.language,
    clientEmail: shoot.clientEmail,
    totalPhotos,
    deliveredAt: new Date().toISOString()
  }
});

/** `isDelivered` says whether the new client can be sent straight to the photos. */
export const shootClientChanged = (
  shoot: Shoot, previousEmail: string, isDelivered: boolean, totalPhotos: number
): ShootClientChangedPayload => ({
  ...envelope(),
  eventType: SHOOT_EVENT_TYPES.CLIENT_CHANGED,
  data: {
    shootId: shoot.id,
    title: shoot.title,
    language: shoot.language,
    clientEmail: shoot.clientEmail,
    previousEmail,
    isDelivered,
    totalPhotos,
    ...place(shoot)
  }
});

export const shootDeleted = (shootId: string): ShootDeletedPayload => ({
  ...envelope(),
  eventType: SHOOT_EVENT_TYPES.DELETED,
  data: { shootId, deletedAt: new Date().toISOString() }
});
