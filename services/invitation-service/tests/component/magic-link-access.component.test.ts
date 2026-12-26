import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { FastifyInstance } from 'fastify';
import mongoose from 'mongoose';
import { createServer } from '../../src/server';
import { InvitationService } from '../../src/services/invitation.service';
import { InvitationRepository } from '../../src/persistence/invitation.repository';
import { MagicLinkRepository } from '../../src/persistence/magic-link.repository';

/**
 * The link a client receives by email is minted by the user.created /
 * user.verified handler, not by MagicLinkService. These tests follow that link
 * through the real validation route.
 */
describe('Magic link access (emailed link → validation route)', () => {
  let app: FastifyInstance;
  let published: Record<string, unknown>[];
  let invitationService: InvitationService;

  beforeAll(async () => {
    app = await createServer({ logger: false, mongoUrl: 'memory' });
    await app.ready();
    published = [];
    invitationService = new InvitationService(new InvitationRepository(), new MagicLinkRepository(), {
      publish: async (_topic, event) => { published.push(event as Record<string, unknown>); },
      connect: async () => undefined,
      disconnect: async () => undefined
    });
  });

  afterAll(async () => { await app?.close(); });

  afterEach(async () => {
    published.length = 0;
    for (const collection of Object.values(mongoose.connection.collections)) {
      await collection.deleteMany({});
    }
  });

  const emailedToken = async (email: string): Promise<string> => {
    await invitationService.handleUserCreatedEvent({
      eventType: 'user.created',
      userId: 'user-1',
      email,
      shootId: 'shoot-1',
      timestamp: new Date().toISOString()
    });
    return String(published[0]?.['magicLinkUrl']).split('/').pop() ?? '';
  };

  it('accepts the token from the emailed link', async () => {
    const token = await emailedToken('client@example.com');

    const res = await app.inject({ method: 'GET', url: `/magic-link/${token}` });

    expect(res.statusCode).toBe(200);
    expect(res.json().data).toMatchObject({ clientEmail: 'client@example.com', shootId: 'shoot-1' });
  });

  it('never stores the emailed token in clear text (ADR-003)', async () => {
    const token = await emailedToken('client@example.com');

    const stored = await mongoose.connection.collection('magiclinks').findOne({});

    expect(stored?.['token']).not.toBe(token);
  });

  it.each(['emma+wedding@example.com', 'hello@tempsdarret.studio'])(
    'creates an invitation for the valid address %s',
    async (email) => {
      await expect(emailedToken(email)).resolves.toMatch(/^[a-f0-9]{64}$/);
    }
  );
});
