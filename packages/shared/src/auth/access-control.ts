import type { FastifyInstance, FastifyRequest } from 'fastify';
import { assertAuthConfigured, readSession, type Session } from './session.js';
import { isSignedOut } from './signed-out.js';

/**
 * Who may call a route. Set it with `{ config: { access: 'client' } }`.
 * A route that says nothing is for the photographer only.
 */
export type Access = 'public' | 'client' | 'photographer';

declare module 'fastify' {
  interface FastifyContextConfig {
    access?: Access;
  }
  interface FastifyRequest {
    session: Session | null;
  }
}

const readToken = (request: FastifyRequest): string | undefined => {
  const [scheme, token] = request.headers.authorization?.split(' ') ?? [];
  if (scheme?.toLowerCase() === 'bearer' && token) {
    return token;
  }
  // <img> and download links cannot send a header, so the cookie works as well
  return /(?:^|;\s*)auth_token=([^;]+)/.exec(request.headers.cookie ?? '')?.[1];
};

/**
 * Guards every route of a service. Call it before registering routes. The
 * service must also consume `sessionEventHandlers`, or a device signed out from
 * a distance would keep its access here.
 */
export const enforceAccess = (app: FastifyInstance, signedOut = isSignedOut): void => {
  assertAuthConfigured();
  app.decorateRequest('session', null);

  app.addHook('onRequest', async (request, reply) => {
    const access = request.routeOptions.config.access ?? 'photographer';
    const token = readToken(request);
    const session = token ? await readSession(token) : null;
    try {
      request.session = session && !await signedOut(session.id) ? session : null;
    } catch (error) {
      request.log.error(error);
      // Never let someone in because the list could not be read
      await reply.code(500).send({ code: 500, message: 'Could not check the session' });
      return;
    }

    // Unknown addresses fall through to the ordinary 404
    if (access === 'public' || request.is404) {
      return;
    }
    if (!request.session) {
      await reply.code(401).send({ code: 401, message: 'Sign in to continue' });
      return;
    }
    if (access === 'photographer' && request.session.role !== 'photographer') {
      await reply.code(403).send({ code: 403, message: 'Not allowed' });
    }
  });
};

/** The session of a guarded route, where the guard has already required one. */
export const sessionOf = (request: FastifyRequest): Session => {
  if (!request.session) {
    throw new Error('Route is not guarded: no session available');
  }
  return request.session;
};
