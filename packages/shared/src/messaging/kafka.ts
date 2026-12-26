import { Kafka, logLevel } from 'kafkajs';

const nextLogs = new Map<string, number>();

/** Logs a failure once a minute at most, so an outage does not fill the logs. */
export function reportFailure(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  const now = Date.now();
  if (now < (nextLogs.get(message) ?? 0)) {
    return;
  }
  if (nextLogs.size > 100) {
    nextLogs.clear();
  }
  nextLogs.set(message, now + 60000);
  // eslint-disable-next-line no-console
  console.error('Messaging failed:', message);
}

export function createKafka(clientId: string, brokers: string[]): Kafka {
  return new Kafka({
    clientId,
    brokers,
    retry: { retries: 0 },
    connectionTimeout: 1000,
    logLevel: logLevel.ERROR,
    logCreator: () => ({ log }) => reportFailure(log.message)
  });
}
