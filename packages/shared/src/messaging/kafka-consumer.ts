import { Kafka, Consumer } from 'kafkajs';
import { reportFailure } from './kafka.js';
import { ZodError } from 'zod';

export type EventHandler = (event: Record<string, unknown>) => Promise<void>;

/**
 * Parse a raw Kafka message and route it to the handler registered for its
 * eventType. Normalizes both event shapes in the system: enveloped events
 * ({ eventType, data: {...} }, e.g. shoot-service) are flattened to
 * { eventType, ...data }; already-flat events pass through unchanged.
 */
export async function dispatchMessage(
  value: Buffer | string | null,
  handlers: Record<string, EventHandler>
): Promise<void> {
  if (value === null) {
    return;
  }

  const parsed = JSON.parse(typeof value === 'string' ? value : value.toString()) as {
    eventType?: string;
    data?: Record<string, unknown>;
    [key: string]: unknown;
  };

  const eventType = parsed.eventType;
  const handler = eventType ? handlers[eventType] : undefined;
  if (!eventType || !handler) {
    return;
  }

  const payload = parsed.data ?? parsed;
  await handler({ ...payload, eventType });
}

/**
 * Dispatches a message, but skips one that can never be understood (broken JSON
 * or missing fields). Retrying it would fail forever and block every event
 * behind it. Any other error is thrown, so Kafka delivers the message again.
 */
export async function dispatchOrSkip(
  value: Buffer | string | null,
  handlers: Record<string, EventHandler>
): Promise<void> {
  try {
    await dispatchMessage(value, handlers);
  } catch (error) {
    if (!(error instanceof ZodError) && !(error instanceof SyntaxError)) {
      throw error;
    }
    // eslint-disable-next-line no-console
    console.error('Skipped an unreadable event:', error.message);
  }
}

export class KafkaConsumer {
  private readonly consumer: Consumer;
  private topics: string[] = [];
  private stopped = true;
  private retry?: ReturnType<typeof setTimeout>;
  private starting?: Promise<void>;

  constructor(
    kafka: Kafka,
    groupId: string,
    private readonly handlers: Record<string, EventHandler>
  ) {
    this.consumer = kafka.consumer({ groupId });
    this.consumer.on(this.consumer.events.CRASH, ({ payload }) => {
      if (!payload.restart) {
        this.scheduleRetry(payload.error);
      }
    });
  }

  async start(topics: string[]): Promise<void> {
    this.topics = topics;
    this.stopped = false;
    this.starting = this.consume();
  }

  private async consume(): Promise<void> {
    try {
      await this.consumer.connect();
      if (this.stopped) {
        return;
      }
      await this.consumer.subscribe({ topics: this.topics, fromBeginning: true });
      if (!this.stopped) {
        await this.consumer.run({
          eachMessage: async ({ message }) => {
            await dispatchOrSkip(message.value, this.handlers);
          }
        });
      }
    } catch (error) {
      this.scheduleRetry(error);
    }
  }

  private scheduleRetry(error: unknown): void {
    if (this.stopped || this.retry) {
      return;
    }
    reportFailure(error);
    this.retry = setTimeout(() => {
      this.retry = undefined;
      this.starting = this.consume();
    }, 1000);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.retry);
    this.retry = undefined;
    await this.starting;
    await this.consumer.disconnect();
  }
}
