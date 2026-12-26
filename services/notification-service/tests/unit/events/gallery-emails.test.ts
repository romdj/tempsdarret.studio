import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NotificationEventHandler } from '../../../src/events/NotificationEventHandler.js';
import { EmailService } from '../../../src/services/EmailService.js';
import { TemplateService } from '../../../src/services/TemplateService.js';
import type { EmailRepository } from '../../../src/services/repositories/EmailRepository.js';
import type { NotificationMessage } from '../../../src/shared/contracts/notifications.types.js';

/** The emails a client really receives, rendered from the built-in templates. */
describe('Gallery emails', () => {
  let sent: NotificationMessage[];
  let handler: NotificationEventHandler;
  const timestamp = '2026-07-17T00:00:00.000Z';

  beforeEach(() => {
    sent = [];
    const templates = new TemplateService();
    vi.spyOn(templates, 'getTemplate').mockResolvedValue(null);
    const repository = {
      send: async (message: NotificationMessage) => { sent.push(message); return { success: true }; }
    } as unknown as EmailRepository;
    handler = new NotificationEventHandler(new EmailService(templates, repository), {
      publish: vi.fn(), connect: vi.fn(), disconnect: vi.fn()
    });
  });

  it('tells the client their photos are online, with a link', async () => {
    await handler.handleGalleryReady({
      eventType: 'gallery.ready', shootId: 's-1', clientEmail: 'emma@example.com',
      eventName: 'Emma & Louis', totalPhotoCount: 42, galleryUrl: 'https://app/auth/magic-link/tok', timestamp
    });

    expect(sent[0]?.recipient.email).toBe('emma@example.com');
    expect(sent[0]?.content.subject).toBe('Your Emma & Louis photos are ready');
    expect(sent[0]?.content.message).toContain('https://app/auth/magic-link/tok');
    expect(sent[0]?.content.html).toContain('Emma &amp; Louis');
  });

  it('tells a guest who is sharing photos with them', async () => {
    await handler.handleGuestInvited({
      eventType: 'guest.invited', invitationId: 'i-1', shootId: 's-1', shootTitle: 'Emma & Louis',
      guestEmail: 'aunt@example.com', invitedBy: 'emma@example.com',
      magicLinkUrl: 'https://app/auth/magic-link/tok', expirationDate: '2026-07-24T12:00:00.000Z', timestamp
    });
    expect(sent[0]?.recipient.email).toBe('aunt@example.com');
    expect(sent[0]?.content.subject).toBe('emma@example.com shared photos with you: Emma & Louis');
    expect(sent[0]?.content.message).toContain('https://app/auth/magic-link/tok');
  });

  it('sends the new link someone asked for, without claiming photos are ready', async () => {
    await handler.handleMagicLinkRequested({
      eventType: 'magic.link.requested', email: 'studio@example.com',
      magicLinkUrl: 'https://app/auth/magic-link/tok', expirationDate: '2026-07-24T12:00:00.000Z', timestamp
    });

    const message = sent[0]?.content.message ?? '';
    expect(sent[0]?.recipient.email).toBe('studio@example.com');
    expect(message).toContain('https://app/auth/magic-link/tok');
    expect(message).toContain(new Date('2026-07-24T12:00:00.000Z').toLocaleDateString());
    expect(message).not.toMatch(/ready/i);
  });
});
