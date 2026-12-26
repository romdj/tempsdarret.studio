import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { canAccessShoot, enforceAccess, issueSession, readSession, type Session } from '../../src/auth';

const client: Session = { email: 'emma@example.com', role: 'client', shootIds: ['shoot-1'] };
const photographer: Session = { email: 'studio@example.com', role: 'photographer', shootIds: [] };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('session', () => {
  it('survives a round trip', async () => {
    const { accessToken, expiresIn } = await issueSession(client, '15m');
    expect(expiresIn).toBe(900);
    expect(await readSession(accessToken)).toEqual(client);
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
    expect(canAccessShoot(client, 'shoot-1')).toBe(true);
    expect(canAccessShoot(client, 'shoot-2')).toBe(false);
    expect(canAccessShoot(photographer, 'shoot-2')).toBe(true);
  });
});

describe('enforceAccess', () => {
  let app: FastifyInstance;

  beforeEach(() => {
    app = Fastify();
    enforceAccess(app);
    app.get('/open', { config: { access: 'public' } }, async () => 'ok');
    app.get('/gallery', { config: { access: 'client' } }, async (request) => request.session);
    app.get('/unmarked', async () => 'ok');
  });

  const get = async (url: string, session?: Session, asCookie = false): Promise<number> => {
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

  it('accepts the session cookie, which images need', async () => {
    expect(await get('/gallery', client, true)).toBe(200);
  });

  it('refuses to start in production without a secret', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('JWT_SECRET', '');
    expect(() => enforceAccess(Fastify())).toThrow('JWT_SECRET');
  });
});
