/**
 * Notification Service Event Contracts
 * Events consumed and published by the event-driven notification service.
 *
 * Consumed events arrive as untyped JSON off Kafka, so they are defined as zod
 * schemas and validated at the boundary (schema.parse) rather than cast. The
 * exported types are inferred from the schemas — one source of truth.
 */

import { z } from 'zod';
import { LanguageSchema } from '@tempsdarret/shared/schemas/shoot.schema';

// Events published before shoots had a language carry none
const language = LanguageSchema.catch('fr');

// Events the notification service CONSUMES (triggers for sending emails)
export const invitationCreatedEventSchema = z.object({
  eventType: z.literal('invitation.created'),
  language,
  invitationId: z.string(),
  shootId: z.string(),
  clientEmail: z.string(),
  clientName: z.string().optional(),
  shootDetails: z.object({
    eventName: z.string(),
    eventDate: z.string().optional(),
    eventLocation: z.string().optional(),
    // Best-effort enrichment upstream — may be absent if the photographer
    // could not be resolved; the email composes with sensible defaults.
    photographerName: z.string().optional(),
    photographerEmail: z.string().optional()
  }),
  magicLinkUrl: z.string(),
  expirationDate: z.string(),
  timestamp: z.string()
});
export type InvitationCreatedEvent = z.infer<typeof invitationCreatedEventSchema>;

// The photos are online (published by the invitation service, with a fresh link)
export const galleryReadyEventSchema = z.object({
  eventType: z.literal('gallery.ready'),
  language,
  shootId: z.string(),
  clientEmail: z.string(),
  eventName: z.string(),
  totalPhotoCount: z.number(),
  galleryUrl: z.string(),
  expirationDate: z.string().optional(),
  timestamp: z.string()
});
export type GalleryReadyEvent = z.infer<typeof galleryReadyEventSchema>;

export const archiveReadyEventSchema = z.object({
  eventType: z.literal('archive.ready'),
  language,
  archiveId: z.string(),
  shootId: z.string(),
  shootTitle: z.string().optional(),
  requestedBy: z.array(z.string()),
  finalSize: z.number().nonnegative(),
  expiresAt: z.iso.datetime()
});
export type ArchiveReadyEvent = z.infer<typeof archiveReadyEventSchema>;

// A client shares their gallery with family or a friend
export const guestInvitedEventSchema = z.object({
  eventType: z.literal('guest.invited'),
  language,
  invitationId: z.string(),
  shootId: z.string(),
  shootTitle: z.string().optional(),
  guestEmail: z.string(),
  invitedBy: z.string(),
  magicLinkUrl: z.string(),
  expirationDate: z.string(),
  timestamp: z.string()
});
export type GuestInvitedEvent = z.infer<typeof guestInvitedEventSchema>;

// Someone asked for a new link; no shoot when it is the photographer signing in
export const magicLinkRequestedEventSchema = z.object({
  eventType: z.literal('magic.link.requested'),
  language,
  email: z.string(),
  shootId: z.string().optional(),
  shootTitle: z.string().optional(),
  magicLinkUrl: z.string(),
  expirationDate: z.string(),
  timestamp: z.string()
});
export type MagicLinkRequestedEvent = z.infer<typeof magicLinkRequestedEventSchema>;

export const shootUpdatedEventSchema = z.object({
  eventType: z.literal('shoot.updated'),
  language,
  shootId: z.string(),
  clientEmail: z.string(),
  clientName: z.string().optional(),
  updateDetails: z.object({
    eventName: z.string(),
    updateMessage: z.string(),
    photographerName: z.string()
  }),
  projectUrl: z.string(),
  timestamp: z.string()
});
export type ShootUpdatedEvent = z.infer<typeof shootUpdatedEventSchema>;

export const shootDeletedEventSchema = z.object({
  eventType: z.literal('shoot.deleted'),
  shootId: z.string()
});

export const magicLinkExpiringEventSchema = z.object({
  eventType: z.literal('magic.link.expiring'),
  language,
  invitationId: z.string(),
  shootId: z.string(),
  clientEmail: z.string(),
  clientName: z.string().optional(),
  expirationDate: z.string(),
  magicLinkUrl: z.string(),
  timestamp: z.string()
});
export type MagicLinkExpiringEvent = z.infer<typeof magicLinkExpiringEventSchema>;

// Events the notification service PUBLISHES (email delivery status)
export interface EmailSentEvent {
  eventType: 'email.sent';
  emailId: string;
  recipientEmail: string;
  templateType: string;
  providerMessageId: string; // From Resend
  correlationId?: string;
  timestamp: string;
}

export interface EmailFailedEvent {
  eventType: 'email.failed';
  emailId: string;
  recipientEmail: string;
  templateType: string;
  error: {
    code: string;
    message: string;
  };
  retryAttempt: number;
  correlationId?: string;
  timestamp: string;
}

export interface EmailDeliveredEvent {
  eventType: 'email.delivered';
  emailId: string;
  recipientEmail: string;
  templateType: string;
  providerMessageId: string;
  correlationId?: string;
  timestamp: string;
}

// Published when the outcome of an invitation email is known: accepted by the
// provider, given up, or simulated because no provider is set up.
export interface InvitationSentEvent {
  eventType: 'invitation.sent';
  invitationId: string;
  email: string;
  shootId: string;
  sentAt: string;
  status: 'sent' | 'failed' | 'simulated';
}

// Union types
export type ConsumedEvent =
  | InvitationCreatedEvent
  | GalleryReadyEvent
  | ArchiveReadyEvent
  | GuestInvitedEvent
  | MagicLinkRequestedEvent
  | ShootUpdatedEvent
  | MagicLinkExpiringEvent;

export type PublishedEvent =
  | EmailSentEvent
  | EmailFailedEvent
  | EmailDeliveredEvent
  | InvitationSentEvent;

// Event type constants
export const CONSUMED_EVENT_TYPES = {
  INVITATION_CREATED: 'invitation.created',
  GALLERY_READY: 'gallery.ready',
  ARCHIVE_READY: 'archive.ready',
  GUEST_INVITED: 'guest.invited',
  MAGIC_LINK_REQUESTED: 'magic.link.requested',
  SHOOT_UPDATED: 'shoot.updated',
  MAGIC_LINK_EXPIRING: 'magic.link.expiring',
} as const;

export const PUBLISHED_EVENT_TYPES = {
  EMAIL_SENT: 'email.sent',
  EMAIL_FAILED: 'email.failed',
  EMAIL_DELIVERED: 'email.delivered',
  INVITATION_SENT: 'invitation.sent',
} as const;