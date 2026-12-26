import { afterEach, expect, it, vi } from 'vitest';
import { reportFailure } from '../../src/messaging/kafka.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('logs a repeated failure once a minute without hiding a different one', () => {
  vi.useFakeTimers();
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  reportFailure(new Error('Kafka is down'));
  reportFailure(new Error('Kafka is down'));
  reportFailure(new Error('Handler failed'));
  expect(log.mock.calls.map(([, message]) => message)).toEqual(['Kafka is down', 'Handler failed']);
  vi.advanceTimersByTime(60000);
  reportFailure(new Error('Kafka is down'));
  expect(log).toHaveBeenCalledTimes(3);
});
