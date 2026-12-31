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
import type { Language } from '@tempsdarret/shared/schemas/shoot.schema';
import { appConfig } from '../config/app.config.js';
import { EmailService } from '../services/EmailService.js';

const STUDIO_NAME = 'Temps d’Arrêt';

function formatSize(bytes: number, language: Language): string {
  const mb = bytes / 1024 ** 2;
  const [size, unit] = mb >= 1024 ? [Number((mb / 1024).toFixed(1)), 'G'] : [Math.ceil(mb), 'M'];
  return language === 'fr' ? `${size.toLocaleString('fr')}\u00a0${unit}o` : `${size} ${unit}B`;
}

/** Where a client types their address to get a new link */
const loginUrl = (language: Language): string => `${appConfig.appBaseUrl}/${language}/login`;

export class NotificationEventHandler {
  constructor(private readonly emailService: EmailService) {}

  // Each email is unique by its link where it has one: every link is minted once,
  // so the same event delivered twice carries the same link, and asking for a new
  // link gives a new email.

  // Scenario 1. The queue publishes invitation.sent once the outcome is known.
  async handleInvitationCreated(event: InvitationCreatedEvent): Promise<void> {
    await this.emailService.queueEmail('magic-link', {
      recipientEmail: event.clientEmail,
      language: event.language,
      recipientName: event.clientName,
      variables: {
        clientName: event.clientName,
        eventName: event.shootDetails.eventName,
        magicLinkUrl: event.magicLinkUrl,
        loginUrl: loginUrl(event.language),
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
      language: event.language,
      variables: {
        eventName: event.eventName,
        totalPhotoCount: event.totalPhotoCount,
        galleryUrl: event.galleryUrl,
        expirationDate: event.expirationDate,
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
    const archiveSize = formatSize(event.finalSize, event.language);

    for (const recipientEmail of event.requestedBy) {
      await this.emailService.queueEmail('archive-ready', {
        recipientEmail,
        language: event.language,
        variables: {
            eventName: event.shootTitle ?? STUDIO_NAME,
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
      language: event.language,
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
      language: event.language,
      variables: {
        eventName: event.shootTitle ?? STUDIO_NAME,
        magicLinkUrl: event.magicLinkUrl,
        loginUrl: loginUrl(event.language),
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
      language: event.language,
      recipientName: event.clientName,
      variables: {
        clientName: event.clientName,
        eventName: event.updateDetails.eventName,
        updateMessage: event.updateDetails.updateMessage,
        projectUrl: event.projectUrl,
        photographerName: event.updateDetails.photographerName,
        updateDate: new Date().toISOString()
      },
      shootId: event.shootId,
      uniqueBy: `${event.shootId} ${event.timestamp}`
    });
  }

  async handleMagicLinkExpiring(event: MagicLinkExpiringEvent): Promise<void> {
    await this.emailService.queueEmail('reminder', {
      recipientEmail: event.clientEmail,
      language: event.language,
      recipientName: event.clientName,
      variables: {
        clientName: event.clientName,
        eventName: STUDIO_NAME,
        expirationDate: event.expirationDate,
        magicLinkUrl: event.magicLinkUrl,
        photographerName: STUDIO_NAME
      },
      shootId: event.shootId,
      uniqueBy: event.magicLinkUrl,
      linkExpiresAt: event.expirationDate
    });
  }
}
