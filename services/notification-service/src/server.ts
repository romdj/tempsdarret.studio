import Fastify, { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { enforceAccess } from '@tempsdarret/shared/auth';
import { EMAIL_STATUSES, type EmailQueue } from './services/EmailQueue.js';

const listQuery = z.object({
  status: z.enum(EMAIL_STATUSES).optional(),
  shootId: z.string().min(1).optional()
});

const REFUSALS = {
  NOT_FOUND: [404, 'Email not found'],
  NOT_FAILED: [409, 'Only an email that was not delivered can be sent again'],
  LINK_EXPIRED: [409, 'The link in this email has expired, send a new one instead']
} as const;

/** Lets the photographer see which emails did not go out, and send them again. */
export function createServer(emails: Pick<EmailQueue, 'list' | 'retry'>): FastifyInstance {
  const app = Fastify();
  enforceAccess(app);

  app.get('/health', { config: { access: 'public' } }, async () => ({
    status: 'healthy',
    service: 'notification-service'
  }));

  app.get('/emails', async (request, reply) => {
    const query = listQuery.safeParse(request.query);
    if (!query.success) {
      return reply.code(400).send({ code: 'INVALID_QUERY', message: z.prettifyError(query.error) });
    }
    return { data: await emails.list(query.data) };
  });

  app.post<{ Params: { id: string } }>('/emails/:id/retry', async (request, reply) => {
    const result = await emails.retry(request.params.id);
    if (typeof result === 'string') {
      const [status, message] = REFUSALS[result];
      return reply.code(status).send({ code: result, message });
    }
    return { data: result };
  });

  return app;
}
