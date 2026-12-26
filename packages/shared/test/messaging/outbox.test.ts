import { afterEach, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { OutboxPublisher } from '../../src/messaging/index.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('backs off up to a minute, then waits for acknowledgement on shutdown', async () => {
  vi.useFakeTimers();
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const rows = mongoose.connection.collection('outbox');
  vi.spyOn(rows, 'createIndex').mockResolvedValue('oldest');
  vi.spyOn(rows, 'findOne').mockResolvedValue({
    _id: new mongoose.Types.ObjectId(), topic: 'shoots', key: 'a', event: { n: 1 }
  });
  vi.spyOn(rows, 'updateOne').mockResolvedValue({
    acknowledged: true, matchedCount: 1, modifiedCount: 1, upsertedCount: 0, upsertedId: null
  });
  const remove = vi.spyOn(rows, 'deleteOne').mockResolvedValue({ acknowledged: true, deletedCount: 1 });
  const kafka = {
    connect: vi.fn(), disconnect: vi.fn(), publish: vi.fn().mockRejectedValue(new Error('offline'))
  };
  const publisher = new OutboxPublisher(kafka);
  await publisher.connect();
  await vi.advanceTimersByTimeAsync(0);
  expect(log).toHaveBeenCalledOnce();
  let calls = 1;
  for (const delay of [1, 2, 4, 8, 16, 32, 60]) {
    await vi.advanceTimersByTimeAsync(delay * 1000 - 1);
    expect(kafka.publish).toHaveBeenCalledTimes(calls++);
    await vi.advanceTimersByTimeAsync(1);
  }
  expect(log).toHaveBeenCalledTimes(3);
  let accept!: () => void;
  kafka.publish.mockReturnValueOnce(new Promise<void>(resolve => { accept = resolve; }));
  await vi.advanceTimersByTimeAsync(60000);
  const stopping = publisher.disconnect();
  expect(remove).not.toHaveBeenCalled();
  expect(kafka.disconnect).not.toHaveBeenCalled();
  accept();
  await stopping;
  expect(remove).toHaveBeenCalledOnce();
  expect(kafka.disconnect).toHaveBeenCalledOnce();
});

it('stops during a pending connection without starting a send', async () => {
  vi.useFakeTimers();
  const rows = mongoose.connection.collection('outbox');
  vi.spyOn(rows, 'createIndex').mockResolvedValue('oldest');
  vi.spyOn(rows, 'findOne').mockResolvedValue({
    _id: new mongoose.Types.ObjectId(), topic: 'shoots', event: { n: 1 }
  });
  let connected!: () => void;
  const kafka = {
    connect: vi.fn(() => new Promise<void>(resolve => { connected = resolve; })),
    disconnect: vi.fn(), publish: vi.fn()
  };
  const publisher = new OutboxPublisher(kafka);
  await publisher.connect();
  await vi.advanceTimersByTimeAsync(0);
  const stopped = vi.fn();
  const stopping = publisher.disconnect().then(stopped);
  await vi.advanceTimersByTimeAsync(10);
  expect(stopped).toHaveBeenCalledOnce();
  connected();
  await stopping;
  await vi.advanceTimersByTimeAsync(0);
  expect(kafka.publish).not.toHaveBeenCalled();
  expect(kafka.disconnect).toHaveBeenCalled();
});
