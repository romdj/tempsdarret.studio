import { findShoot, rememberShoot } from '../persistence/shoots';
import {
  CreateInvitationRequest,
  SendInvitationRequest,
  InvitationQuery,
  Invitation
} from '../shared/contracts/invites.dto';
import { InvitationRepository } from '../persistence/invitation.repository';
import { MagicLinkRepository } from '../persistence/magic-link.repository';
import { EventPublisher } from '../shared/messaging/event-publisher';
import { MagicLinkMinter } from './magic-link-minter';
import { z } from 'zod';

// Shoot context enriched by user-service so the invitation can be composed
// (and its email sent by notification-service) without direct service calls.
interface EnrichedUserEvent {
  studioId: string;
  email: string;
  shootId?: string;
  shootTitle?: string;
  eventDate?: string;
  eventLocation?: string;
  photographerName?: string;
  photographerEmail?: string;
}

// Consumed events arrive as untyped JSON off Kafka — validated at the boundary
// (schema.parse) rather than cast; types are inferred from the schemas.
const enrichedUserEventShape = {
  studioId: z.string().min(1),
  email: z.string(),
  shootId: z.string().optional(),
  shootTitle: z.string().optional(),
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
  studioId: z.string().min(1),
  shootId: z.string(),
  title: z.string().optional()
});

export const shootDeliveredEventSchema = shootCreatedEventSchema.extend({
  eventType: z.literal('shoot.delivered'),
  clientEmail: z.string(),
  title: z.string(),
  totalPhotos: z.number()
});
export type ShootDeliveredEvent = z.infer<typeof shootDeliveredEventSchema>;

type InvitationContext = Omit<EnrichedUserEvent, 'email' | 'shootId'>;

// The email needs something to call a shoot whose title is unknown
const UNTITLED_SHOOT = 'your shoot';

export class InvitationService {
  private readonly minter: MagicLinkMinter;

  constructor(
    private readonly invitationRepository: InvitationRepository,
    magicLinkRepository: MagicLinkRepository,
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
  async handleUserVerifiedEvent(event: UserVerifiedEvent): Promise<Invitation> {
    return this.invite(event.email, event.shootId, event);
  }

  async handleShootCreatedEvent(event: z.infer<typeof shootCreatedEventSchema>): Promise<void> {
    await rememberShoot(event);
  }

  // The photos are online: send a fresh link, the first one has likely expired.
  async handleShootDeliveredEvent(event: ShootDeliveredEvent): Promise<void> {
    await rememberShoot(event);
    const guests = await this.invitationRepository.findByShoot(event.shootId, 'guest', event.studioId);
    for (const email of [event.clientEmail, ...guests.map((guest) => guest.clientEmail)]) {
      await this.announceGallery(event, email);
    }
  }

  private async announceGallery(event: ShootDeliveredEvent, email: string): Promise<void> {
    const { url } = await this.minter.mint(email, 'client', event.studioId, event.shootId);

    await this.eventPublisher.publish('invitations', {
      eventType: 'gallery.ready',
      studioId: event.studioId,
      shootId: event.shootId,
      clientEmail: email,
      eventName: event.title,
      totalPhotoCount: event.totalPhotos,
      galleryUrl: url,
      timestamp: new Date().toISOString()
    });
  }

  async createInvitation(request: CreateInvitationRequest, studioId: string): Promise<Invitation | null> {
    const shoot = await findShoot(request.shootId, studioId);
    if (!shoot) {
      return null;
    }
    return this.invite(request.clientEmail, shoot.shootId, { studioId: shoot.studioId, shootTitle: shoot.title });
  }

  // Publishes everything the notification service needs to write the email.
  private async invite(
    clientEmail: string,
    shootId: string,
    context: InvitationContext
  ): Promise<Invitation> {
    const { studioId } = context;
    const invitation = await this.invitationRepository.create({
      studioId,
      shootId,
      clientEmail,
      ...(context.shootTitle !== undefined && { shootTitle: context.shootTitle }),
      status: 'pending' as const
    });
    const { url, expiresAt } = await this.minter.mint(clientEmail, 'client', studioId, shootId);

    await this.eventPublisher.publish('invitations', {
      eventType: 'invitation.created',
      studioId,
      invitationId: invitation.id,
      shootId: invitation.shootId,
      clientEmail: invitation.clientEmail,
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

  async listInvitations(query: InvitationQuery, studioId: string): Promise<Invitation[]> {
    return this.invitationRepository.list(query, studioId);
  }

  async getInvitation(inviteId: string, studioId: string): Promise<Invitation | null> {
    return this.invitationRepository.findById(inviteId, studioId);
  }

  async sendInvitation(inviteId: string, _request: SendInvitationRequest, studioId: string): Promise<{ sent: boolean }> {
    const invitation = await this.invitationRepository.findById(inviteId, studioId);
    if (invitation === null) {
      throw new Error('Invitation not found');
    }

    // Update invitation status
    await this.invitationRepository.update(inviteId, { status: 'sent' }, studioId);

    // Publish invitation.sent event
    await this.eventPublisher.publish('invitations', {
      eventType: 'invitation.sent',
      studioId,
      invitationId: inviteId,
      shootId: invitation.shootId,
      clientEmail: invitation.clientEmail,
      timestamp: new Date().toISOString()
    });

    return { sent: true };
  }
}