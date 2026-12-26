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

const STUDIO_NAME = 'Temps D’arrêt';

export class NotificationEventHandler {
  constructor(private readonly emailService: EmailService) {}

  // Each email is unique by its link where it has one: every link is minted once,
  // so the same event delivered twice carries the same link, and asking for a new
  // link gives a new email.

  // Scenario 1. The queue publishes invitation.sent once the outcome is known.
  async handleInvitationCreated(event: InvitationCreatedEvent): Promise<void> {
    await this.emailService.queueEmail('magic-link', {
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
      uniqueBy: event.magicLinkUrl,
      linkExpiresAt: event.expirationDate,
      invitationId: event.invitationId
    });
  }

  async handleGalleryReady(event: GalleryReadyEvent): Promise<void> {
    await this.emailService.queueEmail('photos-ready', {
      recipientEmail: event.clientEmail,
      variables: {
        clientName: 'Valued Client',
        eventName: event.eventName,
        totalPhotoCount: event.totalPhotoCount,
        galleryUrl: event.galleryUrl,
        photographerName: STUDIO_NAME
      },
      shootId: event.shootId,
      uniqueBy: event.galleryUrl,
      linkExpiresAt: event.expirationDate
    });
  }

  async handleArchiveReady(event: ArchiveReadyEvent): Promise<void> {
    const shootId = encodeURIComponent(event.shootId);
    const archiveId = encodeURIComponent(event.archiveId);
    const galleryUrl = `${appConfig.appBaseUrl}/galleries/${shootId}?zip=${archiveId}`;
    const mb = event.finalSize / 1024 ** 2;
    const archiveSize = mb >= 1024 ? `${Number((mb / 1024).toFixed(1))} GB` : `${Math.ceil(mb)} MB`;

    for (const recipientEmail of event.requestedBy) {
      await this.emailService.queueEmail('archive-ready', {
        recipientEmail,
        variables: {
          clientName: 'Valued Client',
          eventName: event.shootTitle ?? 'your gallery',
          archiveSize,
          expirationDate: event.expiresAt,
          galleryUrl
        },
        shootId: event.shootId,
        uniqueBy: event.archiveId,
        linkExpiresAt: event.expiresAt
      });
    }
  }

  async handleGuestInvited(event: GuestInvitedEvent): Promise<void> {
    await this.emailService.queueEmail('guest-invitation', {
      recipientEmail: event.guestEmail,
      variables: {
        invitedBy: event.invitedBy,
        eventName: event.shootTitle ?? STUDIO_NAME,
        magicLinkUrl: event.magicLinkUrl,
        expirationDate: event.expirationDate
      },
      shootId: event.shootId,
      uniqueBy: event.magicLinkUrl,
      linkExpiresAt: event.expirationDate
    });
  }

  async handleMagicLinkRequested(event: MagicLinkRequestedEvent): Promise<void> {
    await this.emailService.queueEmail('magic-link', {
      recipientEmail: event.email,
      variables: {
        clientName: 'Valued Client',
        eventName: event.shootTitle ?? STUDIO_NAME,
        magicLinkUrl: event.magicLinkUrl,
        expirationDate: event.expirationDate,
        photographerName: STUDIO_NAME
      },
      shootId: event.shootId,
      uniqueBy: event.magicLinkUrl,
      linkExpiresAt: event.expirationDate
    });
  }

  async handleShootUpdated(event: ShootUpdatedEvent): Promise<void> {
    await this.emailService.queueEmail('shoot-update', {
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
      uniqueBy: `${event.shootId} ${event.timestamp}`
    });
  }

  async handleMagicLinkExpiring(event: MagicLinkExpiringEvent): Promise<void> {
    await this.emailService.queueEmail('reminder', {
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
      uniqueBy: event.magicLinkUrl,
      linkExpiresAt: event.expirationDate
    });
  }
}
