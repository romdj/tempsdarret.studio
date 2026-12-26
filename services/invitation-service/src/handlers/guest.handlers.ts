import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { sessionOf } from '@tempsdarret/shared/auth';
import { InviteGuestRequestSchema } from '../shared/contracts/invites.dto';
import { GuestError, GuestErrorCode, GuestService } from '../services/guest.service';

const STATUS: Record<GuestErrorCode, number> = {
  SHOOT_NOT_FOUND: 404,
  ALREADY_CLIENT: 409,
  TOO_MANY_GUESTS: 409,
  TOO_MANY_EMAILS: 429
};

const fail = async (reply: FastifyReply, status: number, error: string, code?: GuestErrorCode): Promise<void> => {
  await reply.status(status).send({ success: false, error, ...(code && { code }) });
};

/** Guests are managed by the client the shoot belongs to, or the photographer. */
export class GuestHandlers {
  constructor(private readonly guestService: GuestService) {}

  async invite(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const session = sessionOf(request);
    const body = InviteGuestRequestSchema.safeParse(request.body);
    if (!body.success) {
      return fail(reply, 400, 'A shoot and a valid email address are required');
    }
    const { shootId, email } = body.data;
    const studioId = await this.guestService.studioForShoot(session, shootId);
    if (!studioId) {
      return fail(reply, 404, 'Shoot not found', 'SHOOT_NOT_FOUND');
    }
    try {
      const guest = await this.guestService.invite(shootId, email, session.email, studioId);
      await reply.status(201).send({ success: true, data: guest });
    } catch (error) {
      if (!(error instanceof GuestError)) {
        throw error;
      }
      await fail(reply, STATUS[error.code], error.message, error.code);
    }
  }

  async list(
    request: FastifyRequest<{ Querystring: { shootId?: string } }>,
    reply: FastifyReply
  ): Promise<void> {
    const { shootId } = request.query;
    const studioId = typeof shootId === 'string' && await this.guestService.studioForShoot(sessionOf(request), shootId);
    if (!shootId || !studioId) {
      return fail(reply, 404, 'Shoot not found', 'SHOOT_NOT_FOUND');
    }
    await reply.send({ success: true, data: await this.guestService.list(shootId, studioId) });
  }

  async remove(
    request: FastifyRequest<{ Params: { guestId: string } }>,
    reply: FastifyReply
  ): Promise<void> {
    const { guestId } = request.params;
    const session = sessionOf(request);
    const guest = /^[a-f0-9]{24}$/.test(guestId) ? await this.guestService.find(guestId, session) : null;
    if (!guest) {
      return fail(reply, 404, 'Guest not found');
    }
    await this.guestService.remove(guest);
    await reply.status(204).send();
  }
}

export function registerGuestRoutes(fastify: FastifyInstance, handlers: GuestHandlers): void {
  const access = { config: { access: 'client' as const } };
  fastify.post('/invitations/guests', access, handlers.invite.bind(handlers));
  fastify.get<{ Querystring: { shootId?: string } }>('/invitations/guests', access, handlers.list.bind(handlers));
  fastify.delete<{ Params: { guestId: string } }>('/invitations/guests/:guestId', access, handlers.remove.bind(handlers));
}
