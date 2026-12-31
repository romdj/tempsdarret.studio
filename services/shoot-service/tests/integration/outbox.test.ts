import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { authHeaders } from '@tempsdarret/shared/auth/testing';
import { handledEvents, OutboxPublisher } from '@tempsdarret/shared/messaging';
import { createServer } from '../../src/server';

describe('Mongo outbox', () => {
  const rows = mongoose.connection.collection('outbox');
  const kafka = {
    connect: vi.fn(async () => undefined),
    disconnect: vi.fn(async () => undefined),
    publish: vi.fn(async (_topic: string, _event: object, _key?: string) => undefined)
  };
  let publisher: OutboxPublisher;

  beforeEach(() => {
    vi.resetAllMocks();
    publisher = new OutboxPublisher(kafka);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await publisher.disconnect();
  });

  it('retries the oldest event without skipping or losing any', async () => {
    const down = new Error('offline');
    kafka.publish.mockRejectedValueOnce(down).mockRejectedValueOnce(down).mockRejectedValueOnce(down);
    await publisher.connect();
    await publisher.publish('shoots', { n: 1 }, 'a');
    await vi.waitFor(async () => expect(await rows.findOne()).toMatchObject({ attempts: 1, lastError: 'offline' }));
    await publisher.publish('shoots', { n: 2 }, 'a');
    await publisher.publish('shoots', { n: 3 }, 'a');
    await vi.waitFor(async () => expect(await rows.countDocuments()).toBe(0), { timeout: 10000 });
    expect(kafka.publish.mock.calls.map(([, event]) => event)).toEqual(
      [1, 1, 1, 1, 2, 3].map(n => ({ n, eventId: expect.any(String) }))
    );
    // A repeat carries the same id, so whoever reads it can ignore it
    const ids = kafka.publish.mock.calls.map(([, event]) => (event as { eventId: string }).eventId);
    expect(new Set(ids.slice(0, 4)).size).toBe(1);
    expect(new Set(ids).size).toBe(3);
  });

  it('keeps insertion order within one millisecond across a restart', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    kafka.connect.mockRejectedValue(new Error('offline'));
    await publisher.connect();
    await Promise.all([3, 1, 2].map(n => publisher.publish('shoots', { n }, 'a')));
    await publisher.disconnect();
    expect(await rows.distinct('createdAt')).toHaveLength(1);
    vi.useRealTimers();
    kafka.connect.mockResolvedValue(undefined);
    publisher = new OutboxPublisher(kafka);
    await publisher.connect();
    await vi.waitFor(async () => expect(await rows.countDocuments()).toBe(0));
    expect(kafka.publish.mock.calls).toEqual([3, 1, 2].map(n => ['shoots', { n, eventId: expect.any(String) }, 'a']));
  });

  it('accepts a shoot while Kafka is down and stops without waiting for retry', async () => {
    kafka.connect.mockRejectedValue(new Error('offline'));
    await publisher.connect();
    const app = await createServer({ eventPublisher: publisher });
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/shoots',
        headers: await authHeaders(),
        payload: { title: 'Wedding', clientEmail: 'emma@example.com', photographerId: 'p-1' }
      });
      expect(response.statusCode).toBe(201);
      await vi.waitFor(() => expect(kafka.connect).toHaveBeenCalled());
      const start = performance.now();
      await publisher.disconnect();
      expect(performance.now() - start).toBeLessThan(500);
      expect(await rows.findOne()).toMatchObject({
        topic: 'shoots', key: response.json().data.id, event: { eventType: 'shoot.created' }
      });
    } finally {
      await app.close();
    }
  });

  it('retries producer connection without another publish', async () => {
    kafka.connect.mockRejectedValueOnce(new Error('offline'));
    await publisher.connect();
    await publisher.publish('shoots', { n: 1 });
    await vi.waitFor(() => expect(kafka.publish).toHaveBeenCalledOnce(), { timeout: 2500 });
    expect(kafka.connect).toHaveBeenCalledTimes(2);
  });

  it('remembers handled events for each service', async () => {
    await handledEvents('one').add('evt');
    expect(await handledEvents('one').has('evt')).toBe(true);
    expect(await handledEvents('two').has('evt')).toBe(false);
  });
});
