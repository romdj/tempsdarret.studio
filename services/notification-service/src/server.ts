import Fastify, { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { enforceAccess } from '@tempsdarret/shared/auth';
import { EMAIL_STATUSES, type EmailQueue } from './services/EmailQueue.js';
import type { EmailService } from './services/EmailService.js';

const listQuery = z.object({
  status: z.enum(EMAIL_STATUSES).optional(),
  shootId: z.string().min(1).optional()
});

const contactRequest = z.object({
  // One line: it goes into the subject
  name: z.string().trim().min(1).max(100).regex(/^[^\r\n]*$/),
  email: z.email().max(200),
  message: z.string().trim().min(1).max(5000),
  /** Hidden on the page. People leave it empty, programs that fill in every field do not. */
  website: z.string().optional()
});

interface Contact {
  emails: Pick<EmailService, 'queueEmail'>;
  /** Where the messages go. Without an address the form is refused. */
  recipientEmail: string;
}

const REFUSALS = {
  NOT_FOUND: [404, 'Email not found'],
  NOT_FAILED: [409, 'Only an email that was not delivered can be sent again'],
  LINK_EXPIRED: [409, 'The link in this email has expired, send a new one instead']
} as const;

/**
 * Lets the photographer see which emails did not go out, and send them again.
 * Also takes the messages of the public contact form.
 */
export function createServer(emails: Pick<EmailQueue, 'list' | 'retry'>, contact: Contact): FastifyInstance {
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

  app.post('/contact', { config: { access: 'public' }, bodyLimit: 32 * 1024 }, async (request, reply) => {
    const body = contactRequest.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ code: 'INVALID_MESSAGE', message: z.prettifyError(body.error) });
    }
    if (!contact.recipientEmail) {
      console.error('A contact message was refused: set CONTACT_EMAIL or STUDIO_EMAILS');
      return reply.code(503).send({ code: 'NOT_CONFIGURED', message: 'Messages cannot be received right now' });
    }
    const { name, email, message, website } = body.data;
    if (!website) {
      await contact.emails.queueEmail('contact-request', {
        recipientEmail: contact.recipientEmail,
        language: 'fr',
        variables: { name, email, message, replyTo: email },
        // Pressing the button twice sends one email
        uniqueBy: JSON.stringify([email, message])
      });
    }
    return reply.code(202).send({ success: true });
  });

  return app;
}
