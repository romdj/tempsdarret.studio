/**
 * Notification Event Handlers
 *
 * Business handlers for the events that trigger notifications. Kafka plumbing
 * lives in main.ts via the shared KafkaConsumer, which dispatches each event
 * type to the matching handler here.
 */

import {
  InvitationCreatedEvent,
  GalleryReadyEvent,
  ArchiveReadyEvent,
  GuestInvitedEvent,
  MagicLinkRequestedEvent,
  ShootUpdatedEvent,
  MagicLinkExpiringEvent
} from '../shared/contracts/notifications.events.js';
import { appConfig } from '../config/app.config.js';
import { EmailService } from '../services/EmailService.js';
import { EventPublisher } from '@tempsdarret/shared/messaging';
import { generateId } from '../shared/utils/id.js';

const NOTIFICATIONS_TOPIC = 'notifications';
const STUDIO_NAME = 'Temps D’arrêt';

export class NotificationEventHandler {
  constructor(
    private readonly emailService: EmailService,
    private readonly eventPublisher: EventPublisher
  ) {}

  // Scenario 1: invitation.created → send the magic-link email, then publish
  // invitation.sent so the invitation flow can be tracked end-to-end.
  async handleInvitationCreated(event: InvitationCreatedEvent): Promise<void> {
    const result = await this.emailService.sendMagicLinkEmail({
      recipientEmail: event.clientEmail,
      recipientName: event.clientName,
      variables: {
        clientName: event.clientName ?? 'Valued Client',
        eventName: event.shootDetails.eventName,
        magicLinkUrl: event.magicLinkUrl,
        expirationDate: event.expirationDate,
        photographerName: event.shootDetails.photographerName ?? STUDIO_NAME,
        photographerEmail: event.shootDetails.photographerEmail,
        eventDate: event.shootDetails.eventDate,
        eventLocation: event.shootDetails.eventLocation
      },
      shootId: event.shootId,
      correlationId: event.invitationId
    });

    await this.eventPublisher.publish(
      NOTIFICATIONS_TOPIC,
      {
        eventType: 'invitation.sent',
        invitationId: event.invitationId,
        email: event.clientEmail,
        shootId: event.shootId,
        sentAt: new Date().toISOString(),
        status: result.success ? 'sent' : 'failed'
      },
      event.invitationId
    );
  }

  async handleGalleryReady(event: GalleryReadyEvent): Promise<void> {
    await this.emailService.sendPhotosReadyEmail({
      recipientEmail: event.clientEmail,
      variables: {
        clientName: 'Valued Client',
        eventName: event.eventName,
        totalPhotoCount: event.totalPhotoCount,
        galleryUrl: event.galleryUrl,
        photographerName: STUDIO_NAME
      },
      shootId: event.shootId,
      correlationId: generateId()
    });
  }

  async handleArchiveReady(event: ArchiveReadyEvent): Promise<void> {
    const shootId = encodeURIComponent(event.shootId);
    const archiveId = encodeURIComponent(event.archiveId);
    const galleryUrl = `${appConfig.appBaseUrl}/galleries/${shootId}?zip=${archiveId}`;
    const mb = event.finalSize / 1024 ** 2;
    const archiveSize = mb >= 1024 ? `${Number((mb / 1024).toFixed(1))} GB` : `${Math.ceil(mb)} MB`;

    for (const recipientEmail of event.requestedBy) {
      try {
        const result = await this.emailService.sendArchiveReadyEmail({
          recipientEmail,
          variables: {
            clientName: 'Valued Client',
            eventName: event.shootTitle ?? 'your gallery',
            archiveSize,
            expirationDate: event.expiresAt,
            galleryUrl
          },
          shootId: event.shootId,
          correlationId: event.archiveId
        });
        if (!result.success) {
          console.error('ZIP email failed', event.archiveId, result.error);
        }
      } catch (error) {
        console.error('ZIP email failed', event.archiveId, error);
      }
    }
  }

  async handleGuestInvited(event: GuestInvitedEvent): Promise<void> {
    await this.emailService.sendGuestInvitationEmail({
      recipientEmail: event.guestEmail,
      variables: {
        invitedBy: event.invitedBy,
        eventName: event.shootTitle ?? STUDIO_NAME,
        magicLinkUrl: event.magicLinkUrl,
        expirationDate: event.expirationDate
      },
      shootId: event.shootId,
      correlationId: event.invitationId
    });
  }

  async handleMagicLinkRequested(event: MagicLinkRequestedEvent): Promise<void> {
    await this.emailService.sendMagicLinkEmail({
      recipientEmail: event.email,
      variables: {
        clientName: 'Valued Client',
        eventName: event.shootTitle ?? STUDIO_NAME,
        magicLinkUrl: event.magicLinkUrl,
        expirationDate: event.expirationDate,
        photographerName: STUDIO_NAME
      },
      shootId: event.shootId,
      correlationId: generateId()
    });
  }

  async handleShootUpdated(event: ShootUpdatedEvent): Promise<void> {
    await this.emailService.sendShootUpdateEmail({
      recipientEmail: event.clientEmail,
      recipientName: event.clientName,
      variables: {
        clientName: event.clientName ?? 'Valued Client',
        eventName: event.updateDetails.eventName,
        updateMessage: event.updateDetails.updateMessage,
        projectUrl: event.projectUrl,
        photographerName: event.updateDetails.photographerName,
        updateDate: new Date().toLocaleDateString()
      },
      shootId: event.shootId,
      correlationId: generateId()
    });
  }

  async handleMagicLinkExpiring(event: MagicLinkExpiringEvent): Promise<void> {
    await this.emailService.sendReminderEmail({
      recipientEmail: event.clientEmail,
      recipientName: event.clientName,
      variables: {
        clientName: event.clientName ?? 'Valued Client',
        eventName: `Shoot ${event.shootId}`,
        expirationDate: event.expirationDate,
        magicLinkUrl: event.magicLinkUrl,
        photographerName: 'Your Photographer'
      },
      shootId: event.shootId,
      correlationId: event.invitationId
    });
  }
}
