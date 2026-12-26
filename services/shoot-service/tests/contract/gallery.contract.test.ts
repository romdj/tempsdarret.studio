import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { authHeaders } from '@tempsdarret/shared/auth/testing';
import { createServer } from '../../src/server';
import { GalleryService } from '../../src/services/gallery.service';
import { guestEventHandlers } from '../../src/persistence/guests';
import { PhotoRepository } from '../../src/persistence/photo.repository';

describe('Client gallery', () => {
  let app: FastifyInstance;
  let shootId: string;
  const published: { eventType: string; data?: Record<string, unknown> }[] = [];
  const gallery = new GalleryService(new PhotoRepository());

  beforeAll(async () => {
    app = await createServer({
      mongoUrl: 'memory',
      eventPublisher: { publish: async (_topic, event) => { published.push(event); } }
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

  it('hides shoots and favourites from another studio even with a guest invitation', async () => {
    const url = `/shoots/${shootId}`;
    const headers = await authHeaders({ studioId: 'b', email: 'b@example.com' });
    await guestEventHandlers['guest.invited']({ shootId, guestEmail: 'b@example.com' });
    const original = (await deliver()).json().data;
    expect((await app.inject({ url, headers })).statusCode).toBe(404);
    expect((await app.inject({ method: 'PATCH', url, headers, payload: { title: 'Changed' } })).statusCode).toBe(404);
    expect((await app.inject({ url: url + '/gallery', headers })).statusCode).toBe(404);
    for (const method of ['PUT', 'DELETE'] as const) {
      expect((await app.inject({ method, url: url + '/favourites/f-9', headers })).statusCode).toBe(404);
    }
    expect((await app.inject({ method: 'DELETE', url, headers })).statusCode).toBe(404);
    expect((await app.inject({ url: '/shoots', headers })).json()).toMatchObject({ data: [], meta: { total: 0 } });
    expect((await asStudio('GET', url)).json().data).toEqual(original);
    expect((await asStudio('GET', url + '/gallery')).json().data.photos[0].isFavourite).toBe(false);
  });

  it('takes the studio only from the session', async () => {
    const headers = await authHeaders({ studioId: 'b' });
    const created = await app.inject({
      method: 'POST', url: '/shoots', headers,
      payload: { title: 'B', clientEmail: 'emma@example.com', photographerId: 'p-1', studioId: 'a' }
    });
    const { id, studioId } = created.json().data;
    expect(studioId).toBe('b');
    expect(published[0]?.data).toMatchObject({ studioId: 'b' });
    const updated = await app.inject({
      method: 'PATCH', url: `/shoots/${id}`, headers, payload: { studioId: 'a', title: 'New' }
    });
    expect(updated.json().data).toMatchObject({ studioId: 'b', title: 'New' });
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

  it('announces the delivery once', async () => {
    await deliver();
    await deliver();
    expect(published.map((event) => event.eventType)).toEqual(['shoot.delivered']);
    expect(published[0]?.data).toMatchObject({
      shootId, studioId: 'tempsdarret', title: 'Emma & Louis', clientEmail: 'emma@example.com', totalPhotos: 2
    });
  });
});
