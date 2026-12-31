import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import mongoose from 'mongoose';
import { authHeaders } from '@tempsdarret/shared/auth/testing';
import { createServer } from '../../src/server';
import { InvitationService } from '../../src/services/invitation.service';
import { InvitationRepository } from '../../src/persistence/invitation.repository';
import { MagicLinkRepository } from '../../src/persistence/magic-link.repository';

const EMMA = 'emma@example.com';
const AUNT = 'aunt@example.com';

describe('Guests of a client', () => {
  let app: FastifyInstance;
  let invitations: InvitationService;
  const published: Record<string, unknown>[] = [];
  const eventPublisher = {
    publish: async (_topic: string, event: unknown): Promise<void> => {
      published.push(event as Record<string, unknown>);
    },
    connect: async (): Promise<void> => undefined,
    disconnect: async (): Promise<void> => undefined
  };

  beforeAll(async () => {
    app = await createServer({ logger: false, mongoUrl: 'memory', eventPublisher });
    invitations = new InvitationService(new InvitationRepository(), new MagicLinkRepository(), eventPublisher);
  });
  afterAll(async () => { await app?.close(); });

  const inviteClient = async (email: string, shootId: string): Promise<void> => {
    await invitations.handleUserCreatedEvent({
      eventType: 'user.created', userId: 'u', email, shootId, shootTitle: 'Emma & Louis', timestamp: ''
    });
  };
  beforeEach(async () => {
    for (const collection of Object.values(mongoose.connection.collections)) {
      await collection.deleteMany({});
    }
    await inviteClient(EMMA, 'shoot-1');
    published.length = 0;
  });

  const call = async (
    method: 'GET' | 'POST' | 'DELETE', path = '', payload?: Record<string, unknown>, shootIds = ['shoot-1']
  ): Promise<LightMyRequestResponse> => app.inject({
    method,
    url: `/invitations/guests${path}`,
    headers: await authHeaders({ email: EMMA, role: 'client', shootIds }),
    ...(payload && { payload })
  });
  const inviteAunt = async (): Promise<LightMyRequestResponse> =>
    call('POST', '', { shootId: 'shoot-1', email: 'Aunt@Example.com' });
  const openLatestLink = async (): Promise<LightMyRequestResponse> => {
    const token = String(published.at(-1)?.['magicLinkUrl']).split('/').pop();
    return app.inject({ url: `/magic-link/${token}` });
  };

  it('refuses a photographer when only the client invitation has arrived', async () => {
    const res = await app.inject({
      method: 'POST', url: '/invitations/guests', headers: await authHeaders(),
      payload: { shootId: 'shoot-1', email: AUNT }
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('SHOOT_NOT_FOUND');
    expect(published).toEqual([]);
  });

  it('emails the guest a link that opens the shared gallery only as a guest', async () => {
    expect((await inviteAunt()).statusCode).toBe(201);
    expect(published.at(-1)).toMatchObject({
      eventType: 'guest.invited', guestEmail: AUNT, invitedBy: EMMA, shootTitle: 'Emma & Louis'
    });
    expect((await openLatestLink()).json().data).toMatchObject({
      clientEmail: AUNT, shootIds: [], guestShootIds: ['shoot-1']
    });
  });

  it('keeps someone a client of their own shoot while a guest of another', async () => {
    await inviteClient(AUNT, 'shoot-2');
    await inviteAunt();
    expect((await openLatestLink()).json().data)
      .toMatchObject({ shootIds: ['shoot-2'], guestShootIds: ['shoot-1'] });
  });

  it('lists guests once, even when invited again', async () => {
    await inviteAunt();
    expect((await inviteAunt()).statusCode).toBe(201);
    const { data } = (await call('GET', '?shootId=shoot-1')).json();
    expect(data.map((guest: { email: string }) => guest.email)).toEqual([AUNT]);
  });

  it('forgets every invitation and link of a deleted shoot, but not the client\'s other shoot', async () => {
    await inviteClient(EMMA, 'shoot-2');
    const otherLink = published.at(-1)?.['magicLinkUrl'];
    await inviteAunt();
    const guestLink = published.at(-1)?.['magicLinkUrl'];
    published.length = 0;

    await invitations.handleShootDeletedEvent({ eventType: 'shoot.deleted', shootId: 'shoot-1' });

    const open = async (link: unknown): Promise<LightMyRequestResponse> =>
      app.inject({ url: `/magic-link/${String(link).split('/').pop()}` });
    expect((await open(guestLink)).statusCode).toBe(401);
    expect((await open(otherLink)).json().data.shootIds).toEqual(['shoot-2']);
    // Emma is still signed in on a device that knew both shoots
    expect((await call('GET', '?shootId=shoot-1')).json().data).toEqual([]);
    expect((await inviteAunt()).statusCode).toBe(404);
    // The account event was still on its way when the shoot was deleted
    published.length = 0;
    await inviteClient(EMMA, 'shoot-1');
    expect(published).toEqual([]);
    expect(await new InvitationRepository().findShootIds(EMMA, 'client')).toEqual(['shoot-2']);
  });

  it('removes a guest and their unused link', async () => {
    const { id } = (await inviteAunt()).json().data;
    const link = published.at(-1)?.['magicLinkUrl'];
    expect((await call('DELETE', `/${id}`)).statusCode).toBe(204);
    expect(published.at(-1)).toMatchObject({ eventType: 'guest.removed', shootId: 'shoot-1', guestEmail: AUNT });
    const opened = await app.inject({ url: `/magic-link/${String(link).split('/').pop()}` });
    expect(opened.statusCode).toBe(401);
    expect((await call('GET', '?shootId=shoot-1')).json().data).toEqual([]);
  });

  it('refuses anyone but the client of that shoot', async () => {
    const { id } = (await inviteAunt()).json().data;
    expect((await call('POST', '', { shootId: 'shoot-1', email: 'x@example.com' }, [])).statusCode).toBe(404);
    expect((await call('GET', '?shootId=shoot-1', undefined, [])).statusCode).toBe(404);
    expect((await call('DELETE', `/${id}`, undefined, [])).statusCode).toBe(404);
    expect((await app.inject({ url: '/invitations/guests?shootId=shoot-1' })).statusCode).toBe(401);
  });

  it('never removes the client through the guest route', async () => {
    const client = await mongoose.connection.collection('invitations').findOne({ clientEmail: EMMA });
    expect((await call('DELETE', `/${String(client?._id)}`)).statusCode).toBe(404);
  });

  it('refuses the client themself, a bad address and repeated emails', async () => {
    const self = await call('POST', '', { shootId: 'shoot-1', email: EMMA });
    expect([self.statusCode, self.json().code]).toEqual([409, 'ALREADY_CLIENT']);
    expect((await call('POST', '', { shootId: 'shoot-1', email: 'nope' })).statusCode).toBe(400);
    for (let i = 0; i < 3; i++) { await inviteAunt(); }
    expect((await inviteAunt()).statusCode).toBe(429);
  });

  it('tells guests too when the photos are delivered', async () => {
    await inviteAunt();
    published.length = 0;
    await invitations.handleShootDeliveredEvent({
      eventType: 'shoot.delivered', shootId: 'shoot-1', clientEmail: EMMA, title: 'Emma & Louis', totalPhotos: 2
    });
    expect(published.map((event) => event['clientEmail'])).toEqual([EMMA, AUNT]);
  });

  describe('when the photographer corrects the client address', () => {
    const RIGHT = 'emma.b@example.com';
    const correct = async (isDelivered = false): Promise<void> => invitations.handleClientChangedEvent({
      shootId: 'shoot-1', title: 'Emma & Louis', language: 'fr',
      clientEmail: RIGHT, previousEmail: EMMA, isDelivered, totalPhotos: 2
    });
    const openLink = async (link: unknown): Promise<LightMyRequestResponse> =>
      app.inject({ url: `/magic-link/${String(link).split('/').pop()}` });
    const newLinkFor = async (email: string): Promise<LightMyRequestResponse> => {
      await app.inject({ method: 'POST', url: '/magic-link', payload: { email } });
      return openLatestLink();
    };

    it('withdraws the previous address everywhere, with its guests and unused links', async () => {
      await inviteClient(EMMA, 'shoot-1');
      const used = published.at(-1)?.['magicLinkUrl'];
      const { accessToken } = (await openLink(used)).json().data;
      await inviteClient(EMMA, 'shoot-1');
      const unused = published.at(-1)?.['magicLinkUrl'];
      await inviteAunt();
      published.length = 0;

      await correct();

      expect((await openLink(unused)).statusCode).toBe(401);
      const headers = { authorization: `Bearer ${accessToken}` };
      expect((await app.inject({ url: '/invitations/guests?shootId=shoot-1', headers })).statusCode).toBe(401);
      expect(published.map((event) => event['eventType'])).toEqual(
        ['guest.removed', 'session.ended', 'invitation.created']
      );
      expect((await openLatestLink()).json().data).toMatchObject({ clientEmail: RIGHT, shootIds: ['shoot-1'] });

      // Asking for a link, an old page or a late event does not let them back in
      published.length = 0;
      await app.inject({ method: 'POST', url: '/magic-link', payload: { email: EMMA } });
      const res = await app.inject({
        method: 'POST', url: '/invitations', headers: await authHeaders(),
        payload: { shootId: 'shoot-1', clientEmail: EMMA }
      });
      expect(res.statusCode).toBe(404);
      await inviteClient(EMMA, 'shoot-1');
      expect(published).toEqual([]);
    });

    it('keeps their other shoot, and devices that never opened this one', async () => {
      for (const name of ['invitations', 'magiclinks']) {
        await mongoose.connection.collection(name).deleteMany({});
      }
      await inviteClient(EMMA, 'shoot-2');
      const { accessToken } = (await openLatestLink()).json().data;
      await inviteClient(EMMA, 'shoot-1');
      await correct();
      const headers = { authorization: `Bearer ${accessToken}` };
      expect((await app.inject({ url: '/invitations/guests?shootId=shoot-2', headers })).statusCode).toBe(200);
      expect((await newLinkFor(EMMA)).json().data.shootIds).toEqual(['shoot-2']);
    });

    it('sends the new address straight to the photos once delivered', async () => {
      await correct(true);
      expect(published.at(-1)).toMatchObject({ eventType: 'gallery.ready', clientEmail: RIGHT, totalPhotoCount: 2 });
      expect((await openLink(published.at(-1)?.['galleryUrl'])).json().data.shootIds).toEqual(['shoot-1']);
    });
  });

  it('sends nothing about a shoot deleted before its delivery is read', async () => {
    await invitations.handleShootDeletedEvent({ eventType: 'shoot.deleted', shootId: 'shoot-1' });
    published.length = 0;
    await invitations.handleShootDeliveredEvent({
      eventType: 'shoot.delivered', shootId: 'shoot-1', clientEmail: EMMA, title: 'Emma & Louis', totalPhotos: 2
    });
    expect(published).toEqual([]);
  });
});
