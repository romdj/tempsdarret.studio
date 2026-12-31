import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import mongoose from 'mongoose';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { authHeaders } from '@tempsdarret/shared/auth/testing';
import { createServer } from '../../src/server';
import { GalleryService, fileProcessedEventSchema } from '../../src/services/gallery.service';
import { guestEventHandlers } from '../../src/persistence/guests';
import { PendingEvents } from '../../src/events/pending-events';
import { ShootRepository } from '../../src/persistence/shoot.repository';
import { PhotoRepository } from '../../src/persistence/photo.repository';

describe('Client gallery', () => {
  let app: FastifyInstance;
  let shootId: string;
  let publishError: Error | undefined;
  const published: { eventType: string; data?: Record<string, unknown> }[] = [];
  const gallery = new GalleryService(new PhotoRepository());

  beforeAll(async () => {
    app = await createServer({
      mongoUrl: 'memory',
      eventPublisher: { publish: async (_topic, event) => {
        if (publishError) { throw publishError; }
        published.push(event);
      } }
    });
  });
  afterAll(async () => { await app?.close(); });

  const asStudio = async (
    method: 'POST' | 'PATCH' | 'GET', url: string, payload?: Record<string, unknown>
  ): Promise<LightMyRequestResponse> =>
    app.inject({ method, url, headers: await authHeaders(), ...(payload && { payload }) });
  const asClient = async (
    method: 'GET' | 'PUT' | 'DELETE', path: string, shootIds = [shootId]
  ): Promise<LightMyRequestResponse> => app.inject({
    method,
    url: `/shoots/${shootId}${path}`,
    headers: await authHeaders({ email: 'emma@example.com', role: 'client', shootIds })
  });
  const processed = async (fileId: string, filename: string, extra = {}): Promise<void> =>
    gallery.handleFileProcessed({
      fileId, shootId, filename, processingStatus: 'completed', width: 2400, height: 1600, ...extra
    });
  const deliver = async (): Promise<LightMyRequestResponse> =>
    asStudio('PATCH', `/shoots/${shootId}`, { status: 'delivered' });

  beforeEach(async () => {
    const res = await asStudio('POST', '/shoots', {
      title: 'Emma & Louis', clientEmail: 'emma@example.com', photographerId: 'p-1'
    });
    shootId = res.json().data.id;
    published.length = 0;
    await processed('f-10', 'DSC_10.jpg');
    await processed('f-9', 'DSC_9.jpg');
  });

  it('shows the photos in shooting order once delivered', async () => {
    expect((await asClient('GET', '/gallery')).statusCode).toBe(404);
    await deliver();

    const { data } = (await asClient('GET', '/gallery')).json();
    expect(data.shoot).toMatchObject({ id: shootId, title: 'Emma & Louis', status: 'delivered' });
    expect(data.photos).toEqual([
      { id: 'f-9', shootId, filename: 'DSC_9.jpg', width: 2400, height: 1600, isFavourite: false },
      { id: 'f-10', shootId, filename: 'DSC_10.jpg', width: 2400, height: 1600, isFavourite: false }
    ]);
  });

  it('lets the photographer preview it before delivery', async () => {
    const res = await asStudio('GET', `/shoots/${shootId}/gallery`);
    expect(res.json().data.photos).toHaveLength(2);
  });

  it('leaves nothing behind when the shoot is deleted', async () => {
    await deliver();
    const guest = { shootId, guestEmail: 'aunt@example.com' };
    await guestEventHandlers['guest.invited'](guest);
    published.length = 0;
    const remove = async (): Promise<LightMyRequestResponse> =>
      app.inject({ method: 'DELETE', url: `/shoots/${shootId}`, headers: await authHeaders() });

    expect((await remove()).statusCode).toBe(200);

    expect(published).toMatchObject([{ eventType: 'shoot.deleted', data: { shootId } }]);
    expect((await asClient('GET', '/gallery')).statusCode).toBe(404);
    // Events that were still on their way when the shoot was deleted
    await processed('f-11', 'DSC_11.jpg');
    await guestEventHandlers['guest.invited'](guest);
    expect(await mongoose.model('Guest').countDocuments({ shootId })).toBe(0);
    expect(await new PhotoRepository().findByShoot(shootId)).toEqual([]);
    expect((await remove()).statusCode).toBe(404);
    expect(published).toHaveLength(1);
  });

  it('keeps the shoot when its deletion could not be announced', async () => {
    publishError = new Error('database down');
    const url = `/shoots/${shootId}`;
    expect((await app.inject({ method: 'DELETE', url, headers: await authHeaders() })).statusCode).toBe(500);
    publishError = undefined;
    expect((await asStudio('GET', `${url}/gallery`)).json().data.photos).toHaveLength(2);
  });

  it('leaves out files without web versions, and deleted photos', async () => {
    await gallery.handleFileProcessed({
      fileId: 'raw', shootId, filename: 'DSC_9.nef', processingStatus: 'completed'
    });
    await processed('broken', 'DSC_11.jpg', { processingStatus: 'failed' });
    await gallery.handleFileDeleted('f-10');
    await deliver();
    const { data } = (await asClient('GET', '/gallery')).json();
    expect(data.photos.map((photo: { id: string }) => photo.id)).toEqual(['f-9']);
  });

  it.each(['raw', 'jpeg'])('shows only the JPEG when %s arrives first', async (first) => {
    for (const fileType of [first, first === 'raw' ? 'jpeg' : 'raw']) {
      await gallery.handleFileProcessed(fileProcessedEventSchema.parse({
        fileId: fileType, shootId, fileType, processingStatus: 'completed',
        filename: fileType === 'raw' ? 'DSC_1.edit.NEF' : 'dsc_1.EDIT.JPG', width: 1200, height: 800
      }));
    }
    await deliver();
    const ids = async () => (await asClient('GET', '/gallery')).json().data.photos
      .map((photo: { id: string }) => photo.id);
    expect(await ids()).toEqual(['jpeg', 'f-9', 'f-10']);
    expect(published[0]?.data).toMatchObject({ totalPhotos: 3 });
    expect((await asClient('PUT', '/favourites/raw')).statusCode).toBe(404);
    expect((await asClient('PUT', '/favourites/jpeg')).statusCode).toBe(200);

    await gallery.handleFileDeleted('jpeg');
    expect(await ids()).toEqual(['raw', 'f-9', 'f-10']);
    expect((await asClient('PUT', '/favourites/raw')).statusCode).toBe(200);
  });

  it('keeps favourites, even when the photo is processed again', async () => {
    await deliver();
    expect((await asClient('PUT', '/favourites/f-9')).json().data)
      .toEqual({ id: 'f-9', isFavourite: true });
    await processed('f-9', 'DSC_9.jpg');
    const favourites = async (): Promise<string[]> =>
      (await asStudio('GET', `/shoots/${shootId}/gallery`)).json().data.photos
        .filter((photo: { isFavourite: boolean }) => photo.isFavourite)
        .map((photo: { id: string }) => photo.id);
    expect(await favourites()).toEqual(['f-9']);

    await asClient('DELETE', '/favourites/f-9');
    expect(await favourites()).toEqual([]);
  });

  it('refuses another client and photos of another shoot', async () => {
    await deliver();
    expect((await asClient('GET', '/gallery', ['other'])).statusCode).toBe(404);
    expect((await asClient('PUT', '/favourites/f-9', ['other'])).statusCode).toBe(404);
    expect((await asClient('PUT', '/favourites/unknown')).statusCode).toBe(404);
  });

  it('shows a guest the photos without the favourites, until they are removed', async () => {
    const guest = { shootId, guestEmail: 'aunt@example.com' };
    const headers = await authHeaders({ email: 'aunt@example.com', role: 'client', shootIds: [] });
    const open = async (): Promise<LightMyRequestResponse> =>
      app.inject({ url: `/shoots/${shootId}/gallery`, headers });
    await guestEventHandlers['guest.invited'](guest);
    expect((await open()).statusCode).toBe(404);
    await deliver();

    const { data } = (await open()).json();
    expect(data.viewer).toBe('guest');
    expect(data.photos).toHaveLength(2);
    expect(data.photos[0]).not.toHaveProperty('isFavourite');
    const favourite = await app.inject({ method: 'PUT', url: `/shoots/${shootId}/favourites/f-9`, headers });
    expect(favourite.statusCode).toBe(403);
    // The shoot itself carries the client's address
    expect((await app.inject({ url: `/shoots/${shootId}`, headers })).statusCode).toBe(404);

    await guestEventHandlers['guest.removed'](guest);
    expect((await open()).statusCode).toBe(404);
  });

  it('lists what was shared with a guest once delivered, without the client address', async () => {
    const guest = { shootId, guestEmail: 'uncle@example.com' };
    const headers = await authHeaders({ email: 'uncle@example.com', role: 'client', shootIds: [] });
    const shared = async (): Promise<unknown> => (await app.inject({ url: '/shoots/shared', headers })).json().data;
    await guestEventHandlers['guest.invited'](guest);
    expect(await shared()).toEqual([]);

    await deliver();
    expect(await shared()).toEqual([{ id: shootId, title: 'Emma & Louis', status: 'delivered' }]);

    await guestEventHandlers['guest.removed'](guest);
    expect(await shared()).toEqual([]);
  });

  it('keeps the client address in lower case, as sign-in looks it up', async () => {
    const res = await asStudio('POST', '/shoots', {
      title: 'Zoé', clientEmail: 'Zoe@Example.com', photographerId: 'p-1'
    });
    expect(res.json().data.clientEmail).toBe('zoe@example.com');
  });

  it('announces the delivery once', async () => {
    await deliver();
    await deliver();
    expect(published.map((event) => event.eventType)).toEqual(['shoot.delivered']);
    expect(published[0]?.data).toMatchObject({
      shootId, title: 'Emma & Louis', clientEmail: 'emma@example.com', totalPhotos: 2
    });
  });

  it('announces a double click once', async () => {
    const answers = await Promise.all([deliver(), deliver(), deliver()]);
    expect(answers.map((res) => res.statusCode)).toEqual([200, 200, 200]);
    const ids = new Set(published.map((event) => (event as { eventId?: string }).eventId));
    expect(ids.size).toBe(1);
  });

  it('announces a delivery later when it was saved but could not be announced', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    publishError = new Error('stopped halfway');
    expect((await deliver()).statusCode).toBe(200);
    expect(published).toEqual([]);
    publishError = undefined;
    log.mockRestore();

    // The service starts again
    const stop = new PendingEvents(new ShootRepository(), {
      publish: async (_topic, event) => { published.push(event); }
    }).start();
    await vi.waitFor(() => expect(published).toHaveLength(1));
    await stop();
    expect(published[0]).toMatchObject({ eventType: 'shoot.delivered', data: { shootId } });
    const { data } = (await asStudio('GET', `/shoots/${shootId}`)).json();
    expect(data).not.toHaveProperty('pendingEvents');
    expect(await new ShootRepository().withPendingEvents()).toEqual([]);
  });

  it('announces a corrected client address, and that the gallery is open', async () => {
    const correct = async (clientEmail: string): Promise<LightMyRequestResponse> =>
      asStudio('PATCH', `/shoots/${shootId}`, { clientEmail });
    expect((await correct('not an address')).statusCode).toBe(400);
    expect((await correct('EMMA@example.com')).statusCode).toBe(200);
    expect(published).toEqual([]);

    expect((await correct('Emma.B@example.com')).json().data.clientEmail).toBe('emma.b@example.com');
    expect(published).toMatchObject([{ eventType: 'shoot.client-changed', data: {
      shootId, clientEmail: 'emma.b@example.com', previousEmail: 'emma@example.com', isDelivered: false
    } }]);
    await deliver();
    expect(published[1]).toMatchObject({ eventType: 'shoot.delivered', data: { clientEmail: 'emma.b@example.com' } });
    await correct('emma@example.com');
    expect(published[2]).toMatchObject({ data: { isDelivered: true, totalPhotos: 2 } });
  });

  it('never opens the gallery for an address corrected at the same moment', async () => {
    await Promise.all([deliver(), asStudio('PATCH', `/shoots/${shootId}`, { clientEmail: 'right@example.com' })]);
    const types = published.map((event) => event.eventType);
    const delivered = published.find((event) => event.eventType === 'shoot.delivered');
    // Either the right client is told, or the wrong one loses access afterwards
    if (delivered?.data?.['clientEmail'] !== 'right@example.com') {
      expect(types.lastIndexOf('shoot.client-changed')).toBeGreaterThan(types.indexOf('shoot.delivered'));
    }
    expect((await asStudio('GET', `/shoots/${shootId}`)).json().data)
      .toMatchObject({ status: 'delivered', clientEmail: 'right@example.com' });
  });
});
