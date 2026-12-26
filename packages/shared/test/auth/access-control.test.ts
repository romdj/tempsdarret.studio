import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignJWT } from 'jose';
import Fastify, { type FastifyInstance } from 'fastify';
import { ownsShoot, enforceAccess, issueSession, readSession, type Session } from '../../src/auth';

const client: Session = { email: 'emma@example.com', role: 'client', shootIds: ['shoot-1'] };
const photographer: Session = { email: 'studio@example.com', role: 'photographer', studioId: 'a', shootIds: [] };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('session', () => {
  it('refuses to issue or read a photographer session without a studio', async () => {
    vi.stubEnv('JWT_SECRET', 'test-secret');
    const legacy = { ...photographer, studioId: undefined };
    await expect(issueSession(legacy, '15m')).rejects.toThrow();
    const token = await new SignJWT(legacy).setProtectedHeader({ alg: 'HS256' })
      .sign(new TextEncoder().encode('test-secret'));
    expect(await readSession(token)).toBeNull();
  });

  it('checks studio membership for photographers and shoot membership for clients', () => {
    const shoot = { id: 'shoot-1', studioId: 'b' };
    expect(ownsShoot(photographer, shoot)).toBe(false);
    expect(ownsShoot(photographer, { ...shoot, studioId: 'a' })).toBe(true);
    expect(ownsShoot(client, shoot)).toBe(true);
    expect(ownsShoot(client, { ...shoot, id: 'other' })).toBe(false);
  });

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
    expect(ownsShoot(client, { id: 'shoot-1', studioId: 'b' })).toBe(true);
    expect(ownsShoot(client, { id: 'shoot-2', studioId: 'a' })).toBe(false);
    expect(ownsShoot(photographer, { id: 'shoot-2', studioId: 'a' })).toBe(true);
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
