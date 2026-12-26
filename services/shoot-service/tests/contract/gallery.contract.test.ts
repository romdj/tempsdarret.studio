import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { authHeaders } from '@tempsdarret/shared/auth/testing';
import { createServer } from '../../src/server';
import { GalleryService } from '../../src/services/gallery.service';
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

  it('announces the delivery once', async () => {
    await deliver();
    await deliver();
    expect(published.map((event) => event.eventType)).toEqual(['shoot.delivered']);
    expect(published[0]?.data).toMatchObject({
      shootId, title: 'Emma & Louis', clientEmail: 'emma@example.com', totalPhotos: 2
    });
  });
});
