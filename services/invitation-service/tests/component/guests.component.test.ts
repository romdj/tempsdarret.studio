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
      studioId: 'tempsdarret', eventType: 'user.created', userId: 'u', email, shootId, shootTitle: 'Emma & Louis', timestamp: ''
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

  it('hides invitations and guests from another photographer and keeps the guest link valid', async () => {
    await invitations.handleShootCreatedEvent({
      eventType: 'shoot.created', shootId: 'shoot-1', studioId: 'tempsdarret'
    });
    const guest = (await inviteAunt()).json().data;
    const owner = await authHeaders();
    const headers = await authHeaders({ studioId: 'b' });
    const url = '/invitations';
    const before = (await app.inject({ url, headers: owner })).json().data;
    const client = before.find((entry: { clientEmail: string }) => entry.clientEmail === EMMA);
    const item = `${url}/${client.id}`;
    expect((await app.inject({ url, headers })).json().data).toEqual([]);
    expect((await app.inject({ url: item, headers })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `${item}/send`, headers, payload: {} })).statusCode).toBe(404);
    for (const shootId of ['shoot-1', 'missing']) {
      const payload = { shootId, clientEmail: AUNT, studioId: 'b' };
      expect((await app.inject({ method: 'POST', url, headers, payload })).statusCode).toBe(404);
    }
    const guests = '/invitations/guests';
    expect((await app.inject({ url: `${guests}?shootId=shoot-1`, headers })).statusCode).toBe(404);
    expect((await app.inject({
      method: 'POST', url: guests, headers, payload: { shootId: 'shoot-1', email: 'other@example.com' }
    })).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `${guests}/${guest.id}`, headers })).statusCode).toBe(404);
    expect((await app.inject({ url, headers: owner })).json().data).toEqual(before);
    expect(published).toHaveLength(1);
    expect((await openLatestLink()).json().data.guestShootIds).toEqual(['shoot-1']);
  });

  it('emails the guest a link that opens the shared gallery only as a guest', async () => {
    expect((await inviteAunt()).statusCode).toBe(201);
    expect(published.at(-1)).toMatchObject({
      studioId: 'tempsdarret', eventType: 'guest.invited', guestEmail: AUNT, invitedBy: EMMA, shootTitle: 'Emma & Louis'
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

  it('removes a guest and their unused link', async () => {
    const { id } = (await inviteAunt()).json().data;
    const link = published.at(-1)?.['magicLinkUrl'];
    expect((await call('DELETE', `/${id}`)).statusCode).toBe(204);
    expect(published.at(-1)).toMatchObject({ studioId: 'tempsdarret', eventType: 'guest.removed', shootId: 'shoot-1', guestEmail: AUNT });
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
      studioId: 'tempsdarret', eventType: 'shoot.delivered', shootId: 'shoot-1', clientEmail: EMMA, title: 'Emma & Louis', totalPhotos: 2
    });
    expect(published.map((event) => event['clientEmail'])).toEqual([EMMA, AUNT]);
  });
});
