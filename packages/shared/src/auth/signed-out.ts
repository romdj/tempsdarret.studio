import mongoose from 'mongoose';
import { z } from 'zod';
import type { EventHandler } from '../messaging/kafka-consumer.js';

/**
 * Sessions ended before their time. A session is a signed token that any service
 * can check alone, so each one keeps this list in its own database, learned from
 * `session.ended`. An entry disappears once its token has expired anyway.
 */
const rows = (): mongoose.mongo.Collection<{ _id: string; expiresAt: Date }> =>
  mongoose.connection.collection<{ _id: string; expiresAt: Date }>('signed-out-sessions');

export const SESSION_TOPIC = 'sessions';

const sessionEndedSchema = z.object({ sessionId: z.string().min(1), expiresAt: z.coerce.date() });

export const isSignedOut = async (sessionId: string): Promise<boolean> =>
  await rows().findOne({ _id: sessionId }) !== null;

export const sessionEventHandlers = {
  'session.ended': async (event): Promise<void> => {
    const { sessionId, expiresAt } = sessionEndedSchema.parse(event);
    await rows().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    await rows().updateOne({ _id: sessionId }, { $set: { expiresAt } }, { upsert: true });
  }
} satisfies Record<string, EventHandler>;
