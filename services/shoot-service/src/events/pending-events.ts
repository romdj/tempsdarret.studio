import { setTimeout as delay } from 'node:timers/promises';
import type { ShootRepository } from '../persistence/shoot.repository';
import type { EventPublisherPort } from '../shared/messaging';

const SWEEP_EVERY = 30_000;

/**
 * Publishes the events that were saved together with a shoot. A crash can then
 * never leave a shoot delivered without its email: what was not published is
 * published later. An event can go out twice, which its readers ignore.
 */
export class PendingEvents {
  constructor(
    private readonly shoots: ShootRepository,
    private readonly eventPublisher: EventPublisherPort
  ) {}

  /** Never fails: the change is saved, and the sweep tries again. */
  async publish(shootId: string): Promise<void> {
    try {
      for (const event of await this.shoots.pendingEvents(shootId)) {
        await this.eventPublisher.publish('shoots', event, shootId);
        await this.shoots.forgetEvent(shootId, event.eventId);
      }
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(`Could not announce a change to ${shootId}, will try again`, error);
    }
  }

  /** Publishes what an earlier run or a failure left behind, now and regularly. */
  start(): () => Promise<void> {
    const controller = new AbortController();
    const { signal } = controller;
    const run = async (): Promise<void> => {
      while (!signal.aborted) {
        try {
          for (const shootId of await this.shoots.withPendingEvents()) {
            await this.publish(shootId);
          }
        } catch (error) {
          // eslint-disable-next-line no-console
          console.error('Could not look for unpublished events, will try again', error);
        }
        await delay(SWEEP_EVERY, undefined, { signal }).catch(() => undefined);
      }
    };
    const running = run();
    return async () => {
      controller.abort();
      await running;
    };
  }
}
