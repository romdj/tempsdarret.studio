import {
  CreateInvitationRequest,
  SendInvitationRequest,
  InvitationQuery,
  Invitation
} from '../shared/contracts/invites.dto';
import { findShoot, forgetShoot, isDeleted, rememberShoot } from '../persistence/shoots';
import { InvitationRepository } from '../persistence/invitation.repository';
import { MagicLinkRepository } from '../persistence/magic-link.repository';
import { EventPublisher } from '../shared/messaging/event-publisher';
import { MagicLinkMinter } from './magic-link-minter';
import { z } from 'zod';

// Shoot context enriched by user-service so the invitation can be composed
// (and its email sent by notification-service) without direct service calls.
interface EnrichedUserEvent {
  email: string;
  shootId?: string;
  shootTitle?: string;
  language?: string;
  eventDate?: string;
  eventLocation?: string;
  photographerName?: string;
  photographerEmail?: string;
}

// Consumed events arrive as untyped JSON off Kafka — validated at the boundary
// (schema.parse) rather than cast; types are inferred from the schemas.
const enrichedUserEventShape = {
  email: z.string(),
  shootId: z.string().optional(),
  shootTitle: z.string().optional(),
  language: z.string().optional(),
  eventDate: z.string().optional(),
  eventLocation: z.string().optional(),
  photographerName: z.string().optional(),
  photographerEmail: z.string().optional()
};

export const userCreatedEventSchema = z.object({
  ...enrichedUserEventShape,
  eventType: z.literal('user.created'),
  userId: z.string(),
  timestamp: z.string()
});
export type UserCreatedEvent = z.infer<typeof userCreatedEventSchema>;

export const userVerifiedEventSchema = z.object({
  ...enrichedUserEventShape,
  eventType: z.literal('user.verified'),
  userId: z.string(),
  shootId: z.string(),
  timestamp: z.string()
});
export type UserVerifiedEvent = z.infer<typeof userVerifiedEventSchema>;

export const shootCreatedEventSchema = z.object({
  eventType: z.literal('shoot.created'),
  shootId: z.string().min(1),
  title: z.string().optional(),
  language: z.string().optional()
});

export const shootDeletedEventSchema = z.object({
  eventType: z.literal('shoot.deleted'),
  shootId: z.string().min(1)
});

export const shootDeliveredEventSchema = shootCreatedEventSchema.extend({
  eventType: z.literal('shoot.delivered'),
  clientEmail: z.string(),
  title: z.string(),
  totalPhotos: z.number()
});
export type ShootDeliveredEvent = z.infer<typeof shootDeliveredEventSchema>;

type InvitationContext = Omit<EnrichedUserEvent, 'email' | 'shootId'>;

// What the email calls a shoot whose title is unknown, in any language
const UNTITLED_SHOOT = 'Temps d’Arrêt';

export class InvitationService {
  private readonly minter: MagicLinkMinter;

  constructor(
    private readonly invitationRepository: InvitationRepository,
    private readonly magicLinkRepository: MagicLinkRepository,
    private readonly eventPublisher: EventPublisher
  ) {
    this.minter = new MagicLinkMinter(magicLinkRepository);
  }

  // New client: create the invitation and publish invitation.created.
  // An account made outside a shoot (e.g. the photographer's) has nobody to invite.
  async handleUserCreatedEvent(event: UserCreatedEvent): Promise<Invitation | null> {
    return event.shootId === undefined ? null : this.invite(event.email, event.shootId, event);
  }

  // Existing client: same outcome — a fresh magic link and invitation.created —
  // so the notification flow is identical regardless of prior account state.
  async handleUserVerifiedEvent(event: UserVerifiedEvent): Promise<Invitation | null> {
    return this.invite(event.email, event.shootId, event);
  }

  async handleShootCreatedEvent(event: z.infer<typeof shootCreatedEventSchema>): Promise<void> {
    await rememberShoot(event);
  }

  // Links and invitations go. The client keeps access to their other shoots.
  async handleShootDeletedEvent({ shootId }: z.infer<typeof shootDeletedEventSchema>): Promise<void> {
    await forgetShoot(shootId);
    await this.magicLinkRepository.deleteByShoot(shootId);
    await this.invitationRepository.deleteByShoot(shootId);
  }

  // The photos are online: send a fresh link, the first one has likely expired.
  async handleShootDeliveredEvent(event: ShootDeliveredEvent): Promise<void> {
    await rememberShoot(event);
    const guests = await this.invitationRepository.findByShoot(event.shootId, 'guest');
    for (const email of [event.clientEmail, ...guests.map((guest) => guest.clientEmail)]) {
      await this.announceGallery(event, email);
    }
  }

  private async announceGallery(event: ShootDeliveredEvent, email: string): Promise<void> {
    const { url, expiresAt } = await this.minter.mint(email, 'client', event.shootId);

    await this.eventPublisher.publish('invitations', {
      eventType: 'gallery.ready',
      shootId: event.shootId,
      clientEmail: email,
      eventName: event.title,
      language: event.language,
      totalPhotoCount: event.totalPhotos,
      galleryUrl: url,
      expirationDate: expiresAt.toISOString(),
      timestamp: new Date().toISOString()
    });
  }

  async createInvitation(request: CreateInvitationRequest): Promise<Invitation | null> {
    const shoot = await findShoot(request.shootId);
    if (!shoot) {
      return null;
    }
    return this.invite(request.clientEmail, shoot.shootId, { shootTitle: shoot.title, language: shoot.language });
  }

  // Publishes everything the notification service needs to write the email.
  private async invite(
    clientEmail: string,
    shootId: string,
    context: InvitationContext
  ): Promise<Invitation | null> {
    if (await isDeleted(shootId)) {
      return null;
    }
    const invitation = await this.invitationRepository.create({
      shootId,
      clientEmail,
      ...(context.shootTitle !== undefined && { shootTitle: context.shootTitle }),
      status: 'pending' as const
    });
    const { url, expiresAt } = await this.minter.mint(clientEmail, 'client', shootId);

    await this.eventPublisher.publish('invitations', {
      eventType: 'invitation.created',
      invitationId: invitation.id,
      shootId: invitation.shootId,
      clientEmail: invitation.clientEmail,
      language: context.language,
      shootDetails: {
        eventName: context.shootTitle ?? UNTITLED_SHOOT,
        eventDate: context.eventDate,
        eventLocation: context.eventLocation,
        photographerName: context.photographerName,
        photographerEmail: context.photographerEmail
      },
      magicLinkUrl: url,
      expirationDate: expiresAt.toISOString(),
      timestamp: new Date().toISOString()
    });

    return invitation;
  }

  async listInvitations(query: InvitationQuery): Promise<Invitation[]> {
    return this.invitationRepository.list(query);
  }

  async getInvitation(inviteId: string): Promise<Invitation | null> {
    return this.invitationRepository.findById(inviteId);
  }

  async sendInvitation(inviteId: string, _request: SendInvitationRequest): Promise<{ sent: boolean }> {
    const invitation = await this.invitationRepository.findById(inviteId);
    if (invitation === null) {
      throw new Error('Invitation not found');
    }

    // Update invitation status
    await this.invitationRepository.update(inviteId, { status: 'sent' });

    // Publish invitation.sent event
    await this.eventPublisher.publish('invitations', {
      eventType: 'invitation.sent',
      invitationId: inviteId,
      shootId: invitation.shootId,
      clientEmail: invitation.clientEmail,
      timestamp: new Date().toISOString()
    });

    return { sent: true };
  }
}