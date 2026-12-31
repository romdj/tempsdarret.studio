import mongoose from 'mongoose';

// Longer than Kafka keeps an event, or an old one could be handled again
const REMEMBERED_FOR_SECONDS = 90 * 24 * 60 * 60;

export interface HandledEvents {
  has(eventId: string): Promise<boolean>;
  add(eventId: string): Promise<void>;
}

/**
 * The events a service has finished with. Kafka forgets how far a service read
 * after about a week without it, then sends everything it still has. Without
 * this list, clients would get old emails again and lose their current links.
 */
export const handledEvents = (service: string): HandledEvents => {
  const rows = mongoose.connection.collection<{ _id: string; handledAt: Date }>('handled-events');
  // Services can share a database in tests
  const key = (eventId: string): string => `${service}:${eventId}`;
  let indexed = false;
  return {
    has: async (eventId) => await rows.findOne({ _id: key(eventId) }) !== null,
    add: async (eventId) => {
      if (!indexed) {
        await rows.createIndex({ handledAt: 1 }, { expireAfterSeconds: REMEMBERED_FOR_SECONDS });
        indexed = true;
      }
      await rows.updateOne({ _id: key(eventId) }, { $set: { handledAt: new Date() } }, { upsert: true });
    }
  };
};
