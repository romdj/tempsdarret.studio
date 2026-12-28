import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import type { LightMyRequestResponse } from 'fastify';
import { FastifyInstance } from 'fastify';
import mongoose from 'mongoose';
import { readSession } from '@tempsdarret/shared/auth';
import { authHeaders } from '@tempsdarret/shared/auth/testing';
import { appConfig } from '../../src/config/app.config';
import { createServer } from '../../src/server';
import { InvitationService } from '../../src/services/invitation.service';
import { InvitationRepository } from '../../src/persistence/invitation.repository';
import { MagicLinkRepository } from '../../src/persistence/magic-link.repository';

const DAY = 24 * 60 * 60 * 1000;
const EMMA = 'emma@example.com';

/** Follows emailed links through the real routes, as a client would. */
describe('Magic link access', () => {
  let app: FastifyInstance;
  let invitationService: InvitationService;
  const published: Record<string, unknown>[] = [];

  beforeAll(async () => {
    const eventPublisher = {
      publish: async (_topic: string, event: unknown): Promise<void> => {
        published.push(event as Record<string, unknown>);
      },
      connect: async (): Promise<void> => undefined,
      disconnect: async (): Promise<void> => undefined
    };
    app = await createServer({ logger: false, mongoUrl: 'memory', eventPublisher });
    await app.ready();
    invitationService = new InvitationService(
      new InvitationRepository(), new MagicLinkRepository(), eventPublisher
    );
  });

  afterAll(async () => { await app?.close(); });

  afterEach(async () => {
    published.length = 0;
    appConfig.studioEmails = [];
    for (const collection of Object.values(mongoose.connection.collections)) {
      await collection.deleteMany({});
    }
  });

  const invite = async (email = EMMA, shootId = 'shoot-1'): Promise<string> => {
    await invitationService.handleUserCreatedEvent({
      eventType: 'user.created',
      userId: 'user-1',
      email,
      shootId,
      shootTitle: 'Emma & Louis',
      timestamp: new Date().toISOString()
    });
    return latestToken('magicLinkUrl');
  };
  const latestToken = (field: string): string => {
    const url = published.filter((event) => event[field]).at(-1)?.[field];
    return String(url).split('/').pop() ?? '';
  };
  const open = async (token: string): Promise<LightMyRequestResponse> =>
    app.inject({ url: `/magic-link/${token}` });
  const requestLink = async (email: string): Promise<LightMyRequestResponse> =>
    app.inject({ method: 'POST', url: '/magic-link', payload: { email } });

  describe('devices', () => {
    const signInOn = async (device: string, email = EMMA): Promise<string> => {
      const token = await invite(email);
      const res = await app.inject({ url: `/magic-link/${token}`, headers: { 'user-agent': device } });
      return res.json().data.accessToken;
    };
    const as = async (
      token: string, method: 'GET' | 'DELETE' = 'GET', path = ''
    ): Promise<LightMyRequestResponse> =>
      app.inject({ method, url: `/sessions${path}`, headers: { authorization: `Bearer ${token}` } });

    it('lets a client sign out a lost phone from their laptop', async () => {
      const phone = await signInOn('iPhone');
      const laptop = await signInOn('Mac');

      const { data } = (await as(laptop)).json();
      expect(data).toMatchObject([
        { device: 'Mac', email: EMMA, isCurrent: true }, { device: 'iPhone', isCurrent: false }
      ]);
      published.length = 0;
      expect((await as(laptop, 'DELETE', `/${data[1].id}`)).statusCode).toBe(204);

      expect(published).toMatchObject([
        { eventType: 'session.ended', sessionId: data[1].id, expiresAt: data[1].expiresAt }
      ]);
      expect((await as(phone)).statusCode).toBe(401);
      expect((await as(laptop)).json().data).toHaveLength(1);
    });

    it('lets the photographer sign out any device, and a client only their own', async () => {
      const emma = await signInOn('iPhone');
      const noah = await signInOn('Android', 'noah@example.com');
      const [phone] = (await as(emma)).json().data;

      expect((await as(noah, 'GET', `?email=${EMMA}`)).json().data).toMatchObject([{ device: 'Android' }]);
      expect((await as(noah, 'DELETE', `/${phone.id}`)).statusCode).toBe(404);

      const { authorization } = await authHeaders();
      const studio = authorization.replace('Bearer ', '');
      expect((await as(studio, 'GET', `?email=${EMMA}`)).json().data).toMatchObject([{ id: phone.id }]);
      expect((await as(studio, 'DELETE', `/${phone.id}`)).statusCode).toBe(204);
      expect((await as(emma)).statusCode).toBe(401);
    });
  });

  it('signs the client in for 90 days, with all of their shoots', async () => {
    await invite(EMMA, 'shoot-1');
    const token = await invite(EMMA, 'shoot-2');

    const res = await open(token);

    expect(res.statusCode).toBe(200);
    const { accessToken, expiresIn } = res.json().data;
    expect(expiresIn).toBe(90 * DAY / 1000);
    const session = await readSession(accessToken);
    expect(session).toMatchObject({ email: EMMA, role: 'client' });
    expect(session?.shootIds.sort()).toEqual(['shoot-1', 'shoot-2']);
  });

  it('never stores the emailed token in clear text (ADR-003)', async () => {
    const token = await invite();
    const stored = await mongoose.connection.collection('magiclinks').findOne({});
    expect(stored?.['token']).not.toBe(token);
  });

  it.each(['emma+wedding@example.com', 'hello@tempsdarret.studio'])(
    'creates an invitation for the valid address %s',
    async (email) => {
      await expect(invite(email)).resolves.toMatch(/^[a-f0-9]{64}$/);
    }
  );

  it('works once, even for two clicks at the same moment', async () => {
    const token = await invite();
    const results = await Promise.all([open(token), open(token)]);
    expect(results.map((res) => res.statusCode).sort()).toEqual([200, 401]);
    expect((await open(token)).json().code).toBe('USED');
  });

  it('still opens on day 6 and says it has expired on day 8', async () => {
    const early = await invite(EMMA, 'shoot-1');
    const late = await invite(EMMA, 'shoot-2');
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 6 * DAY });
    try {
      expect((await open(early)).statusCode).toBe(200);
      vi.setSystemTime(Date.now() + 2 * DAY);
      expect((await open(late)).json().code).toBe('EXPIRED');
    } finally {
      vi.useRealTimers();
    }
  });

  it('says when a newer link replaced this one, or when it is unknown', async () => {
    const first = await invite();
    await requestLink(EMMA);
    expect((await open(first)).json().code).toBe('REPLACED');
    expect((await open('f'.repeat(64))).json().code).toBe('INVALID');
  });

  it('emails a new link to a client who asks, whatever the letter case', async () => {
    await invite();
    expect((await requestLink('Emma@Example.com')).statusCode).toBe(202);
    expect(published.at(-1)).toMatchObject({
      eventType: 'magic.link.requested', email: EMMA, shootTitle: 'Emma & Louis'
    });
    expect((await open(latestToken('magicLinkUrl'))).statusCode).toBe(200);
  });

  it('answers the same for an unknown address, without sending anything', async () => {
    const res = await requestLink('stranger@example.com');
    expect(res.statusCode).toBe(202);
    expect(res.json()).toEqual({ success: true });
    expect(published).toEqual([]);
  });

  it('sends at most three links a minute to one address', async () => {
    await invite();
    for (let i = 0; i < 5; i++) { await requestLink(EMMA); }
    expect(published.filter((e) => e['magicLinkUrl'])).toHaveLength(3);
  });

  it('refuses a photographer link after the address is removed', async () => {
    appConfig.studioEmails = ['studio@example.com'];
    await requestLink('studio@example.com');
    appConfig.studioEmails = [];

    const token = latestToken('magicLinkUrl');
    const res = await open(token);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ success: false, code: 'INVALID', error: 'Invalid magic link' });
    expect((await open(token)).json()).toEqual(res.json());
    expect(published.map(event => event['eventType'])).toEqual(['magic.link.requested']);
  });

  it('signs the photographer in from the configured address', async () => {
    appConfig.studioEmails = ['studio@example.com'];
    await requestLink('studio@example.com');
    const res = await open(latestToken('magicLinkUrl'));
    expect((await readSession(res.json().data.accessToken))?.role).toBe('photographer');
  });

  it('sends a working link when the photos are delivered', async () => {
    await invite();
    await invitationService.handleShootDeliveredEvent({
      eventType: 'shoot.delivered', shootId: 'shoot-1', clientEmail: EMMA,
      title: 'Emma & Louis', totalPhotos: 42
    });
    expect(published.at(-1)).toMatchObject({ eventType: 'gallery.ready', totalPhotoCount: 42 });
    expect((await open(latestToken('galleryUrl'))).statusCode).toBe(200);
  });

  it.each(['created', 'delivered'])('uses the title from shoot.%s for a manual invitation', async (event) => {
    const shoot = { shootId: 'shoot-1', title: 'Emma & Louis' };
    if (event === 'created') {
      await invitationService.handleShootCreatedEvent({ ...shoot, eventType: 'shoot.created' });
    } else {
      await invitationService.handleShootDeliveredEvent({
        ...shoot, eventType: 'shoot.delivered', clientEmail: EMMA, totalPhotos: 42
      });
    }
    const headers = await authHeaders();
    const res = await app.inject({
      method: 'POST', url: '/invitations', headers, payload: { shootId: 'shoot-1', clientEmail: EMMA }
    });
    expect(res.statusCode).toBe(201);
    expect(published.at(-1)).toMatchObject({
      eventType: 'invitation.created', shootDetails: { eventName: shoot.title }
    });
    expect((await open(latestToken('magicLinkUrl'))).statusCode).toBe(200);
  });

  it('ignores accounts created outside a shoot', async () => {
    await invitationService.handleUserCreatedEvent({
      eventType: 'user.created', userId: 'u', email: EMMA, timestamp: new Date().toISOString()
    });
    expect(published).toEqual([]);
  });
});
