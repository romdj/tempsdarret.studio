import { describe, it, expect, vi } from 'vitest';
import { z } from 'zod';
import { dispatchMessage, dispatchOrSkip } from '../../src/messaging/kafka-consumer.js';

describe('dispatchMessage', () => {
  it('unwraps an enveloped event ({eventType,data}) into a flat event for the handler', async () => {
    const handler = vi.fn();
    const enveloped = JSON.stringify({
      eventId: 'evt_1',
      eventType: 'shoot.created',
      source: 'shoot-service',
      data: { shootId: 'shoot_1', clientEmail: 'c@example.com', photographerId: 'p_1' }
    });

    await dispatchMessage(enveloped, { 'shoot.created': handler });

    expect(handler).toHaveBeenCalledWith({
      eventType: 'shoot.created',
      shootId: 'shoot_1',
      clientEmail: 'c@example.com',
      photographerId: 'p_1'
    });
  });

  it('passes a flat event (no data envelope) straight through', async () => {
    const handler = vi.fn();
    const flat = JSON.stringify({
      eventType: 'user.created',
      userId: 'u_1',
      email: 'c@example.com',
      shootId: 'shoot_1'
    });

    await dispatchMessage(flat, { 'user.created': handler });

    expect(handler).toHaveBeenCalledWith({
      eventType: 'user.created',
      userId: 'u_1',
      email: 'c@example.com',
      shootId: 'shoot_1'
    });
  });

  it('ignores events with no registered handler', async () => {
    const handler = vi.fn();
    const msg = JSON.stringify({ eventType: 'shoot.updated', data: {} });

    await dispatchMessage(msg, { 'shoot.created': handler });

    expect(handler).not.toHaveBeenCalled();
  });

  it('ignores a null message value', async () => {
    const handler = vi.fn();
    await dispatchMessage(null, { 'shoot.created': handler });
    expect(handler).not.toHaveBeenCalled();
  });
});

describe('dispatchOrSkip', () => {
  it('skips a message that can never be read, so it does not block the next ones', async () => {
    const handlers = {
      'shoot.created': async (event: Record<string, unknown>): Promise<void> => {
        z.object({ shootId: z.string() }).parse(event);
      }
    };
    await expect(dispatchOrSkip('not json', handlers)).resolves.toBeUndefined();
    await expect(dispatchOrSkip('{"eventType":"shoot.created"}', handlers)).resolves.toBeUndefined();
  });

  it('lets a temporary failure through, so the message is retried', async () => {
    const handlers = { 'shoot.created': vi.fn().mockRejectedValue(new Error('database down')) };
    await expect(dispatchOrSkip('{"eventType":"shoot.created"}', handlers)).rejects.toThrow('database down');
  });
});

describe('an event that comes again', () => {
  const remember = (): { has: (id: string) => Promise<boolean>; add: (id: string) => Promise<void> } => {
    const ids = new Set<string>();
    return { has: async (id) => ids.has(id), add: async (id) => { ids.add(id); } };
  };
  const delivered = JSON.stringify({ eventId: 'evt_1', eventType: 'shoot.delivered', data: { shootId: 's' } });

  it('is handled once', async () => {
    const handler = vi.fn();
    const handled = remember();
    await dispatchOrSkip(delivered, { 'shoot.delivered': handler }, handled);
    await dispatchOrSkip(delivered, { 'shoot.delivered': handler }, handled);
    await dispatchOrSkip(delivered.replace('evt_1', 'evt_2'), { 'shoot.delivered': handler }, handled);
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('is tried again when it failed the first time', async () => {
    const handler = vi.fn().mockRejectedValueOnce(new Error('database down'));
    const handled = remember();
    await expect(dispatchOrSkip(delivered, { 'shoot.delivered': handler }, handled)).rejects.toThrow();
    await dispatchOrSkip(delivered, { 'shoot.delivered': handler }, handled);
    expect(handler).toHaveBeenCalledTimes(2);
  });
});
