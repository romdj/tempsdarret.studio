/**
 * Notification Service entrypoint.
 *
 * Consumes invitation/shoot events, saves the corresponding emails, and sends
 * them via Resend (EmailQueue). A small HTTP API shows the photographer which
 * emails did not go out. Business logic lives in NotificationEventHandler.
 */

import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { sessionEventHandlers, SESSION_TOPIC } from '@tempsdarret/shared/auth';
import { createKafka, KafkaEventPublisher, OutboxPublisher, KafkaConsumer, type EventHandler } from '@tempsdarret/shared/messaging';
import { appConfig } from './config/app.config.js';
import { TemplateService } from './services/TemplateService.js';
import { EmailRepository } from './services/repositories/EmailRepository.js';
import { EmailQueue } from './services/EmailQueue.js';
import { EmailService } from './services/EmailService.js';
import { createServer } from './server.js';
import { NotificationEventHandler } from './events/NotificationEventHandler.js';
import {
  invitationCreatedEventSchema,
  galleryReadyEventSchema,
  archiveReadyEventSchema,
  guestInvitedEventSchema,
  magicLinkRequestedEventSchema,
  shootDeletedEventSchema,
  shootUpdatedEventSchema,
  magicLinkExpiringEventSchema
} from './shared/contracts/notifications.events.js';

/**
 * Boots the notification-service: connects Kafka + Mongo and wires the
 * event consumer, the email queue and the HTTP API. Returns a `stop` handle
 * for tests. Does NOT disconnect mongoose — the caller owns that, since
 * multiple in-process services share the connection.
 */
export async function startService(): Promise<{ stop: () => Promise<void> }> {
  const kafka = createKafka(appConfig.serviceName, appConfig.kafkaBrokers);
  const eventPublisher = new OutboxPublisher(new KafkaEventPublisher(kafka));

  await mongoose.connect(appConfig.mongoUri);
  await eventPublisher.connect();

  const templateService = new TemplateService();
  const emails = new EmailQueue(new EmailRepository(appConfig.resend), eventPublisher);
  await emails.start();
  const emailService = new EmailService(templateService, emails);
  const handler = new NotificationEventHandler(emailService);

  // Consume invitation/shoot events → save the email to send.
  const handlers: Record<string, EventHandler> = {
    ...sessionEventHandlers,
    'invitation.created': (event) => handler.handleInvitationCreated(invitationCreatedEventSchema.parse(event)),
    'gallery.ready': (event) => handler.handleGalleryReady(galleryReadyEventSchema.parse(event)),
    'archive.ready': (event) => handler.handleArchiveReady(archiveReadyEventSchema.parse(event)),
    'guest.invited': (event) => handler.handleGuestInvited(guestInvitedEventSchema.parse(event)),
    'magic.link.requested': (event) => handler.handleMagicLinkRequested(magicLinkRequestedEventSchema.parse(event)),
    'shoot.updated': (event) => handler.handleShootUpdated(shootUpdatedEventSchema.parse(event)),
    'shoot.deleted': (event) => emails.forgetShoot(shootDeletedEventSchema.parse(event).shootId),
    'magic.link.expiring': (event) => handler.handleMagicLinkExpiring(magicLinkExpiringEventSchema.parse(event))
  };
  const consumer = new KafkaConsumer(kafka, appConfig.serviceName, handlers);
  await consumer.start(['invitations', 'shoots', 'magic-links', 'archives', SESSION_TOPIC]);

  const app = createServer(emails, { emails: emailService, recipientEmail: appConfig.contactEmail });
  await app.listen({ port: appConfig.port, host: appConfig.host });

  // eslint-disable-next-line no-console
  console.log(`${appConfig.serviceName} running on http://${appConfig.host}:${appConfig.port}`);

  return {
    stop: async (): Promise<void> => {
      await consumer.stop();
      await app.close();
      await emails.stop();
      await eventPublisher.disconnect();
    }
  };
}

// Only boot when run as the entrypoint, not when imported by the E2E harness.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  startService()
    .then(({ stop }) => {
      const shutdown = async (): Promise<void> => {
        await stop();
        await mongoose.disconnect();
        process.exit(0);
      };
      process.on('SIGINT', () => { void shutdown(); });
      process.on('SIGTERM', () => { void shutdown(); });
    })
    .catch((error: unknown) => {
      // eslint-disable-next-line no-console
      console.error('Error starting notification-service:', error);
      process.exit(1);
    });
}
