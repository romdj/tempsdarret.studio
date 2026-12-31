import { FastifyInstance } from 'fastify';
import { sessionOf } from '@tempsdarret/shared/auth';
import { findSession, listSessions } from '../persistence/sessions';
import { endSession } from '../services/end-session';
import { EventPublisher } from '../shared/messaging/event-publisher';

/**
 * The devices someone is signed in on. A client sees and signs out their own,
 * the photographer those of anyone.
 */
export function registerSessionRoutes(fastify: FastifyInstance, eventPublisher: EventPublisher): void {
  const access = { config: { access: 'client' as const } };

  fastify.get<{ Querystring: { email?: string } }>('/sessions', access, async (request) => {
    const session = sessionOf(request);
    const { email } = request.query;
    const owner = session.role === 'photographer' && email ? email.toLowerCase() : session.email;
    const devices = await listSessions(owner);
    return {
      success: true,
      data: devices.map(({ shootIds: _internal, ...device }) => ({ ...device, isCurrent: device.id === session.id }))
    };
  });

  fastify.delete<{ Params: { sessionId: string } }>('/sessions/:sessionId', access, async (request, reply) => {
    const session = sessionOf(request);
    const device = await findSession(request.params.sessionId);
    if (!device || (session.role !== 'photographer' && device.email !== session.email)) {
      return reply.status(404).send({ success: false, error: 'Device not found' });
    }
    await endSession(device, eventPublisher);
    return reply.status(204).send();
  });
}
