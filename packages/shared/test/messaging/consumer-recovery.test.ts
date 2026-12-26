import { afterEach, expect, it, vi } from 'vitest';
import type { Kafka } from 'kafkajs';
import { KafkaConsumer } from '../../src/messaging/kafka-consumer.js';

afterEach(() => { vi.useRealTimers(); });

it('retries startup, reads earlier messages and restarts only when KafkaJS gives up', async () => {
  vi.useFakeTimers();
  const client = {
    connect: vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined),
    subscribe: vi.fn(), run: vi.fn(), disconnect: vi.fn(),
    events: { CRASH: 'crash' }, on: vi.fn()
  };
  const consumer = new KafkaConsumer({ consumer: () => client } as unknown as Kafka, 'test', {});
  await consumer.start(['shoots']);
  await vi.advanceTimersByTimeAsync(1000);
  expect(client.subscribe).toHaveBeenCalledWith({ topics: ['shoots'], fromBeginning: true });
  const crash = client.on.mock.calls[0]![1];
  crash({ payload: { restart: true, error: new Error('temporary') } });
  await vi.advanceTimersByTimeAsync(1000);
  expect(client.run).toHaveBeenCalledOnce();
  crash({ payload: { restart: false, error: new Error('handler failed') } });
  await vi.advanceTimersByTimeAsync(1000);
  expect(client.run).toHaveBeenCalledTimes(2);
  await consumer.stop();
  crash({ payload: { restart: false, error: new Error('late crash') } });
  await vi.advanceTimersByTimeAsync(60000);
  expect(client.run).toHaveBeenCalledTimes(2);
});
