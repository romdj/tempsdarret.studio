import { FastifyInstance } from 'fastify';
import { SESSION_TOPIC, sessionEventHandlers, sessionOf } from '@tempsdarret/shared/auth';
import { findSession, listSessions, removeSession } from '../persistence/sessions';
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
      data: devices.map((device) => ({ ...device, isCurrent: device.id === session.id }))
    };
  });

  fastify.delete<{ Params: { sessionId: string } }>('/sessions/:sessionId', access, async (request, reply) => {
    const session = sessionOf(request);
    const device = await findSession(request.params.sessionId);
    if (!device || (session.role !== 'photographer' && device.email !== session.email)) {
      return reply.status(404).send({ success: false, error: 'Device not found' });
    }
    const event = {
      eventType: 'session.ended',
      sessionId: device.id,
      expiresAt: device.expiresAt.toISOString(),
      timestamp: new Date().toISOString()
    };
    await eventPublisher.publish(SESSION_TOPIC, event, device.id);
    // Here at once, in the other services when the event arrives
    await sessionEventHandlers['session.ended'](event);
    // Last, so a device is listed until it is really signed out
    await removeSession(device.id);
    return reply.status(204).send();
  });
}
