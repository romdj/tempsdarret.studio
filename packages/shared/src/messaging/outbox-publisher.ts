import mongoose from 'mongoose';
import type { EventPublisher } from './event-publisher.js';
import { reportFailure } from './kafka.js';

interface Entry {
  topic: string;
  key?: string;
  event: Record<string, unknown>;
  createdAt: Date;
  attempts: number;
  lastError: string | null;
}

// Mongo's ObjectId counter orders inserts from this process within a millisecond.
const oldest = { createdAt: 1, _id: 1 } as const;

export class OutboxPublisher implements EventPublisher {
  private readonly rows = mongoose.connection.collection<Entry>('outbox');
  private writes = Promise.resolve();
  private relay?: Promise<void>;
  private stopped = true;
  private producer: 'offline' | 'connecting' | 'connected' = 'offline';
  private pending = false;
  private wake?: () => void;
  private backingOff = false;

  constructor(private readonly kafka: EventPublisher) {}

  async connect(): Promise<void> {
    this.stopped = false;
    this.relay ??= this.run().finally(async () => {
      this.producer = 'offline';
      this.relay = undefined;
      await this.kafka.disconnect();
    });
  }

  async publish(topic: string, event: object, key?: string): Promise<void> {
    const entry: Entry = {
      topic,
      key,
      event: JSON.parse(JSON.stringify(event)) as Record<string, unknown>,
      createdAt: new Date(),
      attempts: 0,
      lastError: null
    };
    const write = this.writes.then(async () => {
      await this.rows.insertOne(entry);
      this.pending = true;
      if (!this.backingOff) {
        this.wake?.();
      }
    });
    this.writes = write.catch(() => undefined);
    await write;
  }

  async disconnect(): Promise<void> {
    this.stopped = true;
    this.wake?.();
    if (this.producer === 'connecting') {
      // KafkaJS cannot cancel connect. Close it when it settles without delaying shutdown.
      void this.relay?.catch(reportFailure);
      return;
    }
    await this.relay;
  }

  private async run(): Promise<void> {
    let indexed = false;
    let delay = 1000;
    while (!this.stopped) {
      try {
        if (!indexed) {
          await this.rows.createIndex(oldest);
          indexed = true;
        }
        this.pending = false;
        const row = await this.rows.findOne({}, { sort: oldest });
        if (this.stopped) {
          return;
        }
        await this.send(row);
        if (!row && !this.pending) {
          await this.wait(3000);
        }
        delay = 1000;
      } catch (error) {
        reportFailure(error);
        this.backingOff = true;
        await this.wait(delay);
        this.backingOff = false;
        delay = Math.min(delay * 2, 60000);
      }
    }
  }

  private async send(row: mongoose.mongo.WithId<Entry> | null): Promise<void> {
    try {
      if (this.producer !== 'connected') {
        this.producer = 'connecting';
        await this.kafka.connect();
        this.producer = 'connected';
      }
      if (!row || this.stopped) {
        return;
      }
      // The same id each time it is sent, so consumers can recognise a repeat
      await this.kafka.publish(row.topic, { eventId: row._id.toString(), ...row.event }, row.key);
    } catch (error) {
      this.producer = 'offline';
      if (row && !this.stopped) {
        await this.rows.updateOne({ _id: row._id }, {
          $inc: { attempts: 1 },
          $set: { lastError: error instanceof Error ? error.message : String(error) }
        });
      }
      throw error;
    }
    // A crash after Kafka accepts the event but before deletion can deliver it twice.
    await this.rows.deleteOne({ _id: row._id });
  }

  private async wait(ms: number): Promise<void> {
    if (this.stopped) {
      return;
    }
    await new Promise<void>(resolve => {
      const timer = setTimeout(resolve, ms);
      this.wake = (): void => {
        clearTimeout(timer);
        resolve();
      };
    });
    this.wake = undefined;
  }
}
