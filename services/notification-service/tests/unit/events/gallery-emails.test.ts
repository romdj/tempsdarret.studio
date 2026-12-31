import { dispatchMessage } from '@tempsdarret/shared/messaging';
import Handlebars from 'handlebars';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NotificationEventHandler } from '../../../src/events/NotificationEventHandler.js';
import { EmailService } from '../../../src/services/EmailService.js';
import { TemplateService } from '../../../src/services/TemplateService.js';
import {
  archiveReadyEventSchema,
  galleryReadyEventSchema,
  guestInvitedEventSchema,
  invitationCreatedEventSchema,
  magicLinkRequestedEventSchema
} from '../../../src/shared/contracts/notifications.events.js';
import { BUILT_IN_TEMPLATES } from '../../../src/templates/emails.js';
import { appConfig } from '../../../src/config/app.config.js';
import type { NotificationMessage, TemplateType } from '../../../src/shared/contracts/notifications.types.js';

/** The emails a client really receives, rendered from the built-in templates. */
describe('Gallery emails', () => {
  let sent: NotificationMessage[];
  let handler: NotificationEventHandler;
  const timestamp = '2026-07-17T00:00:00.000Z';

  beforeEach(() => {
    sent = [];
    const templates = new TemplateService();
    vi.spyOn(templates, 'getTemplate').mockResolvedValue(null);
    handler = new NotificationEventHandler(new EmailService(templates, {
      add: async (message) => { sent.push(message); }
    }));
  });

  const link = 'https://app/auth/magic-link/tok';
  const expirationDate = '2026-07-24T12:00:00.000Z';
  const invitation = {
    eventType: 'invitation.created', invitationId: 'i-1', shootId: 's-1', clientEmail: 'emma@example.com',
    shootDetails: { eventName: 'Emma & Louis' }, magicLinkUrl: link, expirationDate, timestamp
  };
  const archive = {
    eventType: 'archive.ready', shootId: 's/1', archiveId: 'zip &2', shootTitle: 'Emma & Louis',
    requestedBy: ['emma@example.com', 'louis@example.com'], finalSize: 2.5 * 1024 ** 3,
    expiresAt: expirationDate, readyAt: timestamp, downloadUrl: '/files/archives/2/download'
  };

  it('invites the client in French unless the shoot says otherwise', async () => {
    await handler.handleInvitationCreated(invitationCreatedEventSchema.parse(invitation));
    await handler.handleInvitationCreated(invitationCreatedEventSchema.parse({ ...invitation, language: 'en' }));

    expect(sent[0]?.content.subject).toBe('Votre accès à «\u00a0Emma & Louis\u00a0»');
    expect(sent[0]?.content.message).toBe([
      'Bonjour,',
      'Voici votre lien personnel pour «\u00a0Emma & Louis\u00a0».',
      `Ouvrir mon espace\u00a0: ${link}`,
      'Ce lien n’est valable qu’une seule fois, et ce jusqu’au 24 juillet 2026.',
      'Au-delà de cette date ou si le lien ne fonctionne pas, il est possible de redemander un lien ici.',
      `Redemander un accès vers mon espace\u00a0: ${appConfig.appBaseUrl}/fr/login`,
      'Temps d’Arrêt'
    ].join('\n\n'));
    expect(sent[0]?.content.html).toContain('Emma &amp; Louis');
    expect(sent[0]?.content.html).toContain(`href="${link}"`);

    expect(sent[1]?.content.subject).toBe('Your access to Emma & Louis');
    expect(sent[1]?.content.message).toContain('This link works only once, until 24 July 2026.');
    expect(sent[1]?.content.message).toContain(`Open my space: ${link}`);
    expect(sent[1]?.content.html).toContain(`href="${appConfig.appBaseUrl}/en/login"`);
  });

  it('writes the first day of a month the French way', async () => {
    await handler.handleInvitationCreated(invitationCreatedEventSchema.parse({ ...invitation, expirationDate: '2028-01-01T12:00:00.000Z' }));
    expect(sent[0]?.content.message).toContain('jusqu’au 1er janvier 2028.');
  });

  it('greets the client by name when it is known', async () => {
    await handler.handleInvitationCreated(invitationCreatedEventSchema.parse({ ...invitation, clientName: 'Emma' }));
    expect(sent[0]?.content.message).toMatch(/^Bonjour Emma,/);
  });

  it('tells the client their gallery is open, with a link', async () => {
    const ready = {
      eventType: 'gallery.ready', shootId: 's-1', clientEmail: 'emma@example.com', language: 'fr',
      eventName: 'Emma & Louis', totalPhotoCount: 42, galleryUrl: link, timestamp
    };
    await handler.handleGalleryReady(galleryReadyEventSchema.parse({ ...ready, expirationDate }));
    await handler.handleGalleryReady(galleryReadyEventSchema.parse(ready));

    expect(sent[0]?.recipient.email).toBe('emma@example.com');
    expect(sent[0]?.content.subject).toBe('La galerie «\u00a0Emma & Louis\u00a0» est ouverte');
    expect(sent[0]?.content.message).toContain(link);
    expect(sent[0]?.content.message).toContain('24 juillet 2026');
    expect(sent[1]?.content.message).not.toContain('Invalid');
  });

  it.each([
    ['fr', '2,5\u00a0Go', '24 juillet 2026', 'Votre fichier ZIP est prêt\u00a0: «\u00a0Emma & Louis\u00a0»'],
    ['en', '2.5 GB', '24 July 2026', 'Your ZIP for Emma & Louis is ready']
  ])('emails each requester the ZIP size, expiry and encoded gallery link (%s)', async (language, size, date, subject) => {
    const { eventType, ...data } = { ...archive, language };
    await dispatchMessage(JSON.stringify({ eventType, timestamp, data }), {
      'archive.ready': (event) => handler.handleArchiveReady(archiveReadyEventSchema.parse(event))
    });

    expect(sent.map((message) => message.recipient.email)).toEqual(archive.requestedBy);
    const url = `${appConfig.appBaseUrl}/galleries/s%2F1?zip=zip%20%262`;
    for (const { content } of sent) {
      expect(content.subject).toBe(subject);
      expect(content.message).toContain(url);
      expect(content.html).toContain(`href="${Handlebars.escapeExpression(url)}"`);
      for (const body of [content.message, content.html]) {
        expect(body).toContain(size);
        expect(body).toContain(date);
        expect(body).not.toContain(archive.downloadUrl);
      }
    }
  });

  it('tells a guest who is sharing photos with them', async () => {
    await handler.handleGuestInvited(guestInvitedEventSchema.parse({
      eventType: 'guest.invited', invitationId: 'i-1', shootId: 's-1', shootTitle: 'Emma & Louis',
      guestEmail: 'aunt@example.com', invitedBy: 'emma@example.com', magicLinkUrl: link, expirationDate, timestamp
    }));
    expect(sent[0]?.recipient.email).toBe('aunt@example.com');
    expect(sent[0]?.content.subject).toBe('emma@example.com vous invite à voir «\u00a0Emma & Louis\u00a0»');
    expect(sent[0]?.content.message).toContain(link);
  });

  it('sends the new link someone asked for, without claiming a gallery is open', async () => {
    await handler.handleMagicLinkRequested(magicLinkRequestedEventSchema.parse({
      eventType: 'magic.link.requested', email: 'studio@example.com', magicLinkUrl: link, expirationDate, timestamp
    }));
    expect(sent[0]?.recipient.email).toBe('studio@example.com');
    expect(sent[0]?.content.message).toContain(link);
    expect(sent[0]?.content.message).not.toContain('galerie');
  });
});

describe('Built-in emails', () => {
  it('says the same things in both languages, and leaves nothing unfilled', async () => {
    const templates = new TemplateService();
    const variables = {
      eventName: 'Emma', invitedBy: 'emma@example.com', magicLinkUrl: 'https://app/a', loginUrl: 'https://app/fr/login', galleryUrl: 'https://app/b',
      expirationDate: '2026-07-24T12:00:00.000Z', archiveSize: '1 GB', updateMessage: 'Hello'
    };
    const placeholders = (text: string): string[] => [...new Set(text.match(/{{[^}]+}}/g))].sort();
    for (const [type, fr] of Object.entries(BUILT_IN_TEMPLATES.fr)) {
      const en = BUILT_IN_TEMPLATES.en[type as TemplateType];
      expect(placeholders(fr.templates.text), type).toEqual(placeholders(en.templates.text));
      for (const template of [fr, en]) {
        const { subject, text, html } = await templates.renderTemplate(template, variables);
        for (const part of [subject, text, html]) {
          expect(part, type).not.toMatch(/undefined|Invalid|{{/);
        }
      }
      // No plain space where French needs a non-breaking one
      expect(fr.templates.text + fr.templates.subject, type).not.toMatch(/« | [»:;?!]/);
    }
  });
});
