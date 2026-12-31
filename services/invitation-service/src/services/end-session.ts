import { SESSION_TOPIC, sessionEventHandlers } from '@tempsdarret/shared/auth';
import { removeSession, type DeviceSession } from '../persistence/sessions';
import { EventPublisher } from '../shared/messaging/event-publisher';

/** Signs a device out: here at once, in the other services when the event arrives. */
export async function endSession({ id, expiresAt }: DeviceSession, eventPublisher: EventPublisher): Promise<void> {
  const event = {
    eventType: 'session.ended',
    sessionId: id,
    expiresAt: expiresAt.toISOString(),
    timestamp: new Date().toISOString()
  };
  await eventPublisher.publish(SESSION_TOPIC, event, id);
  await sessionEventHandlers['session.ended'](event);
  // Last, so a device is listed until it is really signed out
  await removeSession(id);
}
