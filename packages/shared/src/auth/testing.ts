import type { FastifyInstance, InjectOptions } from 'fastify';
import { issueSession, type Session } from './session.js';

/** Headers for a signed-in request, for tests. */
export const authHeaders = async (session: Partial<Session> = {}): Promise<{ authorization: string }> => {
  const { accessToken } = await issueSession(
    {
      email: 'studio@example.com', role: 'photographer', shootIds: [], ...session,
      studioId: session.role === 'client' ? undefined : session.studioId ?? 'tempsdarret'
    },
    '1h'
  );
  return { authorization: `Bearer ${accessToken}` };
};

/**
 * Makes every later `app.inject()` a signed-in request (as the photographer
 * unless told otherwise), so a test can focus on what the route does.
 */
export const signIn = async (app: FastifyInstance, session: Partial<Session> = {}): Promise<void> => {
  const headers = await authHeaders(session);
  const inject = app.inject.bind(app) as (options: InjectOptions) => ReturnType<typeof app.inject>;
  app.inject = ((options: InjectOptions | string) => {
    const request = typeof options === 'string' ? { url: options } : options;
    return inject({ ...request, headers: { ...headers, ...request.headers } });
  }) as typeof app.inject;
};
