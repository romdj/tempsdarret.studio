import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { canAccessShoot, enforceAccess, issueSession, readSession, type NewSession } from '../../src/auth';

const client: NewSession = { email: 'emma@example.com', role: 'client', shootIds: ['shoot-1'] };
const photographer: NewSession = { email: 'studio@example.com', role: 'photographer', shootIds: [] };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('session', () => {
  it('survives a round trip', async () => {
    const { sessionId, accessToken, expiresIn } = await issueSession(client, '15m');
    expect(expiresIn).toBe(900);
    expect(await readSession(accessToken)).toEqual({ ...client, id: sessionId });
  });

  it('is refused once expired', async () => {
    const { accessToken } = await issueSession(client, '15m');
    vi.useFakeTimers({ now: Date.now() + 16 * 60 * 1000, toFake: ['Date'] });
    expect(await readSession(accessToken)).toBeNull();
  });

  it('is refused when signed with another secret', async () => {
    const { accessToken } = await issueSession(client, '15m');
    vi.stubEnv('JWT_SECRET', 'another-secret');
    expect(await readSession(accessToken)).toBeNull();
  });

  it('limits a client to their own shoots', () => {
    expect(canAccessShoot({ ...client, id: '1' }, 'shoot-1')).toBe(true);
    expect(canAccessShoot({ ...client, id: '1' }, 'shoot-2')).toBe(false);
    expect(canAccessShoot({ ...photographer, id: '2' }, 'shoot-2')).toBe(true);
  });
});

describe('enforceAccess', () => {
  let app: FastifyInstance;
  const signedOut = new Set<string>();

  beforeEach(() => {
    app = Fastify();
    signedOut.clear();
    enforceAccess(app, async (id) => signedOut.has(id));
    app.get('/open', { config: { access: 'public' } }, async () => 'ok');
    app.get('/gallery', { config: { access: 'client' } }, async (request) => request.session);
    app.get('/unmarked', async () => 'ok');
  });

  const get = async (url: string, session?: NewSession, asCookie = false): Promise<number> => {
    const token = session ? (await issueSession(session, '15m')).accessToken : undefined;
    const headers = token === undefined
      ? {}
      : asCookie
        ? { cookie: `theme=dark; auth_token=${token}` }
        : { authorization: `Bearer ${token}` };
    return (await app.inject({ url, headers })).statusCode;
  };

  it.each([
    ['/open', undefined, 200],
    ['/gallery', undefined, 401],
    ['/gallery', client, 200],
    ['/gallery', photographer, 200],
    ['/unmarked', undefined, 401],
    ['/unmarked', client, 403],
    ['/unmarked', photographer, 200],
    ['/nowhere', undefined, 404]
  ])('%s as %o answers %i', async (url, session, status) => {
    expect(await get(url, session)).toBe(status);
  });

  it('refuses a device that was signed out, and only that one', async () => {
    const [lost, kept] = await Promise.all([issueSession(client, '15m'), issueSession(client, '15m')]);
    signedOut.add(lost.sessionId);
    const statusOf = async (token: string): Promise<number> =>
      (await app.inject({ url: '/gallery', headers: { authorization: `Bearer ${token}` } })).statusCode;
    expect(await statusOf(lost.accessToken)).toBe(401);
    expect(await statusOf(kept.accessToken)).toBe(200);
  });

  it('lets nobody in when it cannot tell who was signed out', async () => {
    const down = Fastify();
    enforceAccess(down, async () => { throw new Error('mongodb://secret is down'); });
    down.get('/gallery', { config: { access: 'client' } }, async () => 'ok');
    const { accessToken } = await issueSession(client, '15m');
    const res = await down.inject({ url: '/gallery', headers: { authorization: `Bearer ${accessToken}` } });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ code: 500, message: 'Could not check the session' });
  });

  it('accepts the session cookie, which images need', async () => {
    expect(await get('/gallery', client, true)).toBe(200);
  });

  it('refuses to start in production without a secret', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('JWT_SECRET', '');
    expect(() => enforceAccess(Fastify())).toThrow('JWT_SECRET');
  });
});
