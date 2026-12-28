import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { authHeaders } from '@tempsdarret/shared/auth/testing';
import { NotificationEventHandler } from '../../src/events/NotificationEventHandler.js';
import { createServer } from '../../src/server.js';
import { EmailQueue, type EmailRecord } from '../../src/services/EmailQueue.js';
import { EmailService } from '../../src/services/EmailService.js';
import { TemplateService } from '../../src/services/TemplateService.js';
import type { NotificationMessage, SendResult } from '../../src/shared/contracts/notifications.types.js';

const HOUR = 3_600_000;
const LINK = 'https://app/auth/magic-link/tok';
const down: SendResult = { success: false, error: { code: 'application_error', message: 'Down', retryable: true } };
const refused: SendResult = { success: false, error: { code: 'validation_error', message: 'Bad address', retryable: false } };
const ok: SendResult = { success: true, messageId: 're_1' };

describe('Email queue', () => {
  let mongo: MongoMemoryServer;
  let queue: EmailQueue;
  let handler: NotificationEventHandler;
  let emailService: EmailService;
  const rows = mongoose.connection.collection('emails');
  const send = vi.fn<(message: NotificationMessage) => Promise<SendResult>>();
  const publish = vi.fn(async (_topic: string, _event: object, _key?: string) => undefined);

  const open = async (): Promise<void> => {
    queue = new EmailQueue({ send }, { publish });
    const templates = new TemplateService();
    vi.spyOn(templates, 'getTemplate').mockResolvedValue(null);
    emailService = new EmailService(templates, queue);
    handler = new NotificationEventHandler(emailService);
    await queue.start();
  };
  /** The service restarts later, which is also how a test skips the wait between tries. */
  const restartAfter = async (ms: number): Promise<void> => {
    await queue.stop();
    vi.setSystemTime(Date.now() + ms);
    await open();
  };
  const invitation = (id = 'inv_1', link = LINK) => ({
    eventType: 'invitation.created' as const, language: 'en' as const, invitationId: id, shootId: 's-1', clientEmail: `${id}@example.com`,
    shootDetails: { eventName: 'Emma & Louis' }, magicLinkUrl: link,
    expirationDate: new Date(Date.now() + 7 * 24 * HOUR).toISOString(), timestamp: new Date().toISOString()
  });
  const signIn = (link: string) => ({
    eventType: 'magic.link.requested' as const, language: 'fr' as const, email: 'emma@example.com', magicLinkUrl: link,
    expirationDate: new Date(Date.now() + HOUR).toISOString(), timestamp: new Date().toISOString()
  });
  // In seconds, roughly: vi.waitFor moves the fake clock while it polls
  const untilNext = (email: EmailRecord): number => ((email.nextAttemptAt?.getTime() ?? 0) - Date.now()) / 1000;
  const eventually = async (expected: Partial<EmailRecord>): Promise<EmailRecord> =>
    vi.waitFor(async () => {
      const [email] = await queue.list({});
      expect(email).toMatchObject(expected);
      return email as EmailRecord;
    }, { timeout: 3000 });

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
  }, 60000);
  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    send.mockReset().mockResolvedValue(ok);
    publish.mockClear();
    await mongoose.connection.collection('deleted-shoots').deleteMany({});
    await open();
  });
  afterEach(async () => {
    await queue.stop();
    await rows.deleteMany({});
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('sends the email, announces the invitation and forgets the link', async () => {
    await handler.handleInvitationCreated(invitation());
    await eventually({ status: 'sent', attempts: 1, recipient: 'inv_1@example.com', shootId: 's-1', nextAttemptAt: null });
    expect(send.mock.calls[0]?.[0].content.message).toContain(LINK);
    expect(publish).toHaveBeenCalledExactlyOnceWith(
      'notifications',
      expect.objectContaining({ eventType: 'invitation.sent', invitationId: 'inv_1', status: 'sent' }),
      'inv_1'
    );
    const stored = await rows.findOne();
    expect(stored).toMatchObject({ providerMessageId: 're_1' });
    expect(JSON.stringify(stored)).not.toContain('magic-link/tok');
  });

  it('keeps trying through an outage and a restart, with the same email id', async () => {
    send.mockResolvedValue(down);
    await handler.handleInvitationCreated(invitation());
    const first = await eventually({ status: 'pending', attempts: 1, lastError: 'application_error: Down' });
    expect(untilNext(first)).toBeCloseTo(60, 0);
    await restartAfter(58_000);
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(send).toHaveBeenCalledOnce();
    await restartAfter(2000);
    const second = await eventually({ status: 'pending', attempts: 2 });
    expect(untilNext(second)).toBeCloseTo(120, 0);
    expect(publish).not.toHaveBeenCalled();

    send.mockResolvedValue(ok);
    await restartAfter(120_000);
    await eventually({ status: 'sent', attempts: 3, lastError: null });
    expect(new Set(send.mock.calls.map(([message]) => message.id)).size).toBe(1);
  });

  it('gives up after 24 hours, never waiting more than one', async () => {
    send.mockResolvedValue(down);
    const start = Date.now();
    await handler.handleInvitationCreated(invitation());
    let email = await eventually({ attempts: 1 });
    while (email.status === 'pending') {
      const wait = (email.nextAttemptAt?.getTime() ?? 0) - Date.now();
      expect(wait).toBeLessThanOrEqual(HOUR);
      await restartAfter(wait);
      email = await eventually({ attempts: email.attempts + 1 });
    }
    expect(email.status).toBe('failed');
    expect(Date.now() - start).toBeGreaterThan(22 * HOUR);
    expect(Date.now() - start).toBeLessThanOrEqual(24 * HOUR);
    expect(publish).toHaveBeenCalledExactlyOnceWith('notifications', expect.objectContaining({ status: 'failed' }), 'inv_1');
  }, 20000);

  it('fails a refused address at once without holding up the next email', async () => {
    send.mockResolvedValueOnce(refused);
    await handler.handleInvitationCreated(invitation('inv_1'));
    await handler.handleInvitationCreated(invitation('inv_2', `${LINK}2`));
    await vi.waitFor(async () => {
      expect(await queue.list({ status: 'failed' })).toMatchObject([{ recipient: 'inv_1@example.com', attempts: 1 }]);
      expect(await queue.list({ status: 'sent' })).toMatchObject([{ recipient: 'inv_2@example.com' }]);
    });
  });

  it('sends one email for an event delivered twice, and two for two sign-in requests', async () => {
    const event = invitation();
    await handler.handleInvitationCreated(event);
    await eventually({ status: 'sent' });
    await handler.handleInvitationCreated(event);
    await handler.handleMagicLinkRequested(signIn(`${LINK}a`));
    await handler.handleMagicLinkRequested(signIn(`${LINK}b`));
    await vi.waitFor(async () => expect(await queue.list({ status: 'sent' })).toHaveLength(3));
    expect(await queue.list({})).toHaveLength(3);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('does not send a link that expired while the provider was down', async () => {
    send.mockResolvedValue(down);
    await handler.handleMagicLinkRequested(signIn(LINK));
    const email = await eventually({ attempts: 1 });
    await restartAfter(2 * HOUR);
    await eventually({ status: 'failed', lastError: 'The link expired before the email could be sent' });
    expect(send).toHaveBeenCalledOnce();
    expect(await queue.retry(email.id)).toBe('LINK_EXPIRED');
  });

  it('forgets the emails of a deleted shoot and sends no more of them', async () => {
    send.mockResolvedValue(down);
    await handler.handleInvitationCreated(invitation());
    await handler.handleMagicLinkRequested(signIn(LINK));
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));

    await queue.forgetShoot('s-1');
    // This event was still on its way when the shoot was deleted
    await handler.handleInvitationCreated(invitation('inv_2'));

    await vi.waitFor(async () => expect(await queue.list({})).toMatchObject([{ recipient: 'emma@example.com' }]));
    expect(await rows.countDocuments({ shootId: 's-1' })).toBe(0);
  });

  describe('contact form', () => {
    const write = async (payload: object, recipientEmail = 'studio@example.com') => {
      const app = createServer(queue, { emails: emailService, recipientEmail });
      const res = await app.inject({ method: 'POST', url: '/contact', payload });
      await app.close();
      return res.statusCode;
    };
    const visitor = { name: 'Léa & Tom', email: 'lea@example.com', message: 'L’été prochain ?\nC\'est <b>possible</b> ?' };

    it('reaches the photographer once, who can reply to the visitor', async () => {
      expect(await write(visitor)).toBe(202);
      expect(await write(visitor)).toBe(202);
      await eventually({ status: 'sent', type: 'contact-request', recipient: 'studio@example.com' });
      expect(send).toHaveBeenCalledTimes(1);
      const message = send.mock.calls[0]?.[0];
      expect(message?.variables).toMatchObject({ replyTo: 'lea@example.com' });
      expect(message?.content.subject).toBe('Message de Léa & Tom depuis le site');
      expect(message?.content.message).toContain(visitor.message);
      expect(message?.content.html).toContain('&lt;b&gt;possible');
      expect(message?.content.html).toContain('white-space');
    });

    it('drops what a program fills in, and refuses what cannot be answered', async () => {
      expect(await write({ ...visitor, website: 'https://spam.example' })).toBe(202);
      expect(await write({ ...visitor, email: 'nobody' })).toBe(400);
      expect(await write({ ...visitor, name: 'Léa\nBcc: x@example.com' })).toBe(400);
      expect(await write({ ...visitor, message: ' ' })).toBe(400);
      expect(await write(visitor, '')).toBe(503);
      expect(await queue.list({})).toEqual([]);
    });
  });

  it('never calls a simulated email sent', async () => {
    send.mockResolvedValue({ success: true, simulated: true });
    await handler.handleInvitationCreated(invitation());
    await eventually({ status: 'simulated', sentAt: null });
    expect(publish).toHaveBeenCalledWith('notifications', expect.objectContaining({ status: 'simulated' }), 'inv_1');
  });

  it('waits for the email being sent when closing, and keeps the next one', async () => {
    let accept!: (result: SendResult) => void;
    send.mockReturnValueOnce(new Promise(resolve => { accept = resolve; }));
    await handler.handleInvitationCreated(invitation('inv_1'));
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
    vi.setSystemTime(Date.now() + 1);
    await handler.handleInvitationCreated(invitation('inv_2', `${LINK}2`));
    const stopping = queue.stop();
    accept(ok);
    await stopping;
    expect(await queue.list({})).toMatchObject([{ status: 'pending' }, { status: 'sent' }]);
  });

  it('shows the photographer what failed, never the link, and sends it again on request', async () => {
    send.mockResolvedValueOnce(refused);
    await handler.handleInvitationCreated(invitation());
    const { id } = await eventually({ status: 'failed' });
    const app = createServer(queue, { emails: emailService, recipientEmail: 'studio@example.com' });
    try {
      const headers = await authHeaders();
      const failed = await app.inject({ url: '/emails?status=failed&shootId=s-1', headers });
      expect(failed.json().data).toMatchObject([{ id, status: 'failed', lastError: 'validation_error: Bad address' }]);
      expect(failed.body).not.toContain(LINK);
      expect((await app.inject({ url: '/emails?shootId=other', headers })).json().data).toEqual([]);
      expect((await app.inject({ url: '/emails?status=nope', headers })).statusCode).toBe(400);

      const again = (emailId: string) => app.inject({ method: 'POST', url: `/emails/${emailId}/retry`, headers });
      expect((await again(id)).statusCode).toBe(200);
      await eventually({ status: 'sent', attempts: 1 });
      expect(await again(id)).toMatchObject({ statusCode: 409 });
      expect(await again('unknown')).toMatchObject({ statusCode: 404 });

      const client = await authHeaders({ role: 'client', shootIds: ['s-1'] });
      expect((await app.inject({ url: '/emails', headers: client })).statusCode).toBe(403);
      expect((await app.inject({ method: 'POST', url: `/emails/${id}/retry` })).statusCode).toBe(401);
      expect((await app.inject({ url: '/health' })).statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });
});
