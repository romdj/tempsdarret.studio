import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import type { LightMyRequestResponse } from 'fastify';
import { FastifyInstance } from 'fastify';
import mongoose from 'mongoose';
import { readSession } from '@tempsdarret/shared/auth';
import { authHeaders } from '@tempsdarret/shared/auth/testing';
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
    vi.unstubAllEnvs();
    for (const collection of Object.values(mongoose.connection.collections)) {
      await collection.deleteMany({});
    }
  });

  const invite = async (email = EMMA, shootId = 'shoot-1', studioId = 'tempsdarret'): Promise<string> => {
    await invitationService.handleUserCreatedEvent({
      eventType: 'user.created',
      studioId,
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

  it('uses the latest invitation site and limits both kinds of access to that studio', async () => {
    vi.stubEnv('STUDIOS', JSON.stringify(['a', 'b'].map(id => ({
      id, name: id, siteUrl: `https://${id}.example/`, photographerEmails: []
    }))));
    const repository = new InvitationRepository();
    for (const studioId of ['a', 'b']) {
      await repository.create({
        studioId, shootId: `guest-${studioId}`, clientEmail: EMMA, status: 'pending'
      }, 'guest');
      await invite(EMMA, `client-${studioId}`, studioId);
    }
    await requestLink(EMMA);
    expect(published.at(-1)).toMatchObject({
      eventType: 'magic.link.requested', studioId: 'b', shootId: 'client-b',
      magicLinkUrl: expect.stringMatching(/^https:\/\/b\.example\/auth\/magic-link\//)
    });
    const { data } = (await open(latestToken('magicLinkUrl'))).json();
    expect(data).toMatchObject({ shootIds: ['client-b'], guestShootIds: ['guest-b'] });
    expect((await readSession(data.accessToken))?.shootIds).toEqual(['client-b']);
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

  it('signs the photographer in from the configured address', async () => {
    vi.stubEnv('STUDIOS', '');
    vi.stubEnv('STUDIO_EMAILS', 'studio@example.com');
    await requestLink('studio@example.com');
    vi.stubEnv('STUDIOS', JSON.stringify([{
      id: 'b', name: 'B', siteUrl: 'https://b.example', photographerEmails: ['studio@example.com']
    }]));
    const res = await open(latestToken('magicLinkUrl'));
    expect(await readSession(res.json().data.accessToken)).toMatchObject({ role: 'photographer', studioId: 'b' });
  });

  it('refuses a link when the photographer has been removed', async () => {
    vi.stubEnv('STUDIOS', JSON.stringify([{
      id: 'b', name: 'B', siteUrl: 'https://b.example', photographerEmails: [EMMA]
    }]));
    await requestLink(EMMA);
    const token = latestToken('magicLinkUrl');
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    vi.stubEnv('STUDIOS', '[]');
    const res = await open(token);
    expect(res.statusCode).toBe(401);
    expect(res.json().code).toBe('INVALID');
  });

  it('sends a working link when the photos are delivered', async () => {
    await invite();
    await invitationService.handleShootDeliveredEvent({
      studioId: 'tempsdarret', eventType: 'shoot.delivered', shootId: 'shoot-1', clientEmail: EMMA,
      title: 'Emma & Louis', totalPhotos: 42
    });
    expect(published.at(-1)).toMatchObject({ studioId: 'tempsdarret', eventType: 'gallery.ready', totalPhotoCount: 42 });
    expect((await open(latestToken('galleryUrl'))).statusCode).toBe(200);
  });

  it('includes a link when the photographer invites by hand', async () => {
    await invitationService.handleShootCreatedEvent({
      eventType: 'shoot.created', shootId: 'shoot-1', studioId: 'tempsdarret'
    });
    const headers = await authHeaders();
    const res = await app.inject({
      method: 'POST', url: '/invitations', headers, payload: { shootId: 'shoot-1', clientEmail: EMMA }
    });
    expect(res.statusCode).toBe(201);
    expect((await open(latestToken('magicLinkUrl'))).statusCode).toBe(200);
  });

  it('ignores accounts created outside a shoot', async () => {
    await invitationService.handleUserCreatedEvent({
      studioId: 'tempsdarret', eventType: 'user.created', userId: 'u', email: EMMA, timestamp: new Date().toISOString()
    });
    expect(published).toEqual([]);
  });
});
