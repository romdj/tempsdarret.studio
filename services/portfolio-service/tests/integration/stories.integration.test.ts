import { authHeaders } from '@tempsdarret/shared/auth/testing';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import mongoose from 'mongoose';
import type { StoryService } from '../../src/services/story.service.js';
import { configureTestInfra, dropTestDatabase } from '../support/test-infra.js';

/** What a visitor of the public site gets, and what file-service is told. */
describe('Stories', () => {
  let app: { start(): Promise<void>; stop(): Promise<void>; getServer(): unknown; getStories(): StoryService };
  let server: FastifyInstance;
  let publish: MockInstance<StoryService['eventPublisher']['publish']>;
  let portfolioId: string;
  let galleryId: string;

  const visit = async (url: string): Promise<LightMyRequestResponse> => server.inject({ url });
  const studio = async (
    method: 'POST' | 'PATCH' | 'PUT' | 'DELETE' | 'GET', url: string, payload?: object
  ): Promise<LightMyRequestResponse> =>
    server.inject({ method, url, headers: await authHeaders(), ...(payload && { payload }) });
  const processed = async (fileId: string, shootId = 'shoot-1'): Promise<void> =>
    app.getStories().eventHandlers['file.processed']({
      fileId, shootId, processingStatus: 'completed', width: 2400, height: 1600
    });
  const lastPublic = (): unknown => {
    const events = publish.mock.calls.map(([, event]) => event as Record<string, unknown>);
    return events.filter((event) => event['eventType'] === 'gallery.public-photos').at(-1)?.['fileIds'];
  };

  beforeAll(async () => {
    configureTestInfra('tempsdarret-portfolios-stories-test');
    const { PortfolioServiceApp } = await import('../../src/main.js');
    app = new PortfolioServiceApp();
    await app.start();
    server = app.getServer() as FastifyInstance;
  });
  afterAll(async () => {
    await dropTestDatabase();
    await app.stop();
  });
  beforeEach(async () => {
    vi.restoreAllMocks();
    for (const name of ['Portfolio', 'Gallery', 'GalleryImage', 'KnownPhoto']) {
      await mongoose.model(name).deleteMany({});
    }
    publish = vi.spyOn(app.getStories()['eventPublisher'], 'publish');
    for (const id of ['a', 'b', 'c']) { await processed(id); }
    portfolioId = (await studio('POST', '/portfolios', {
      photographerId: 'romain', title: 'Mariages', visibility: 'public', urlSlug: 'weddings'
    })).json().data.id;
    galleryId = (await studio('POST', '/galleries', {
      portfolioId, shootId: 'shoot-1', type: 'portfolio_showcase', title: 'Élodie & Louis',
      description: 'Un jour d’août', en: { description: 'A day in August' }, password: 'secret'
    })).json().data.id;
    await studio('PUT', `/galleries/${galleryId}/photos`, {
      photos: [{ fileId: 'b', caption: 'Les mains' }, { fileId: 'a', isCover: true }]
    });
  });
  const publishStory = async (isPublished = true): Promise<LightMyRequestResponse> =>
    studio('PATCH', `/galleries/${galleryId}`, { isPublished });

  it('shows nothing until the story is published', async () => {
    expect((await visit('/stories')).json().data).toEqual([]);
    expect((await visit('/stories/weddings/elodie-louis')).statusCode).toBe(404);
    expect(lastPublic()).toEqual([]);

    await publishStory();

    const photo = { width: 2400, height: 1600 };
    const summary = {
      category: 'weddings', slug: 'elodie-louis', photoCount: 2, cover: { id: 'a', ...photo },
      fr: { title: 'Élodie & Louis', description: 'Un jour d’août' },
      en: { title: 'Élodie & Louis', description: 'A day in August' }
    };
    expect((await visit('/stories')).json().data).toEqual([summary]);
    expect((await visit('/stories/weddings/elodie-louis')).json().data).toEqual({
      ...summary, photos: [{ id: 'b', ...photo, caption: 'Les mains' }, { id: 'a', ...photo }]
    });
    expect(lastPublic()).toEqual(['b', 'a']);
  });

  it('hides the photos again with the story or its category', async () => {
    await publishStory();
    await publishStory(false);
    expect(lastPublic()).toEqual([]);

    await publishStory();
    await studio('PATCH', `/portfolios/${portfolioId}`, { visibility: 'private' });
    expect(lastPublic()).toEqual([]);
    expect((await visit('/stories/weddings/elodie-louis')).statusCode).toBe(404);

    await studio('PATCH', `/portfolios/${portfolioId}`, { visibility: 'unlisted' });
    expect((await visit('/stories')).json().data).toEqual([]);
    expect((await visit('/stories/weddings/elodie-louis')).statusCode).toBe(200);

    await studio('DELETE', `/portfolios/${portfolioId}`);
    expect(lastPublic()).toEqual([]);
  });

  it('never shows a client gallery', async () => {
    await studio('PATCH', `/galleries/${galleryId}`, { type: 'client_gallery', isPublished: true });
    expect((await visit('/stories')).json().data).toEqual([]);
    expect(lastPublic()).toEqual([]);
  });

  it('drops the photos of a deleted shoot, and its story', async () => {
    await processed('d', 'shoot-2');
    const { id } = (await studio('POST', '/galleries', {
      portfolioId, type: 'portfolio_showcase', title: 'Élodie & Louis'
    })).json().data;
    await studio('PUT', `/galleries/${id}/photos`, { photos: [{ fileId: 'c' }, { fileId: 'd' }] });
    await studio('PATCH', `/galleries/${id}`, { isPublished: true });
    await publishStory();

    await app.getStories().eventHandlers['shoot.deleted']({ shootId: 'shoot-1' });

    expect((await visit('/stories')).json().data).toMatchObject([{ slug: 'elodie-louis-2', photoCount: 1 }]);
    expect(lastPublic()).toEqual(['d']);
    await app.getStories().eventHandlers['file.deleted']({ fileId: 'd' });
    expect((await visit('/stories')).json().data).toEqual([]);
  });

  it('refuses unknown photos and an address already taken', async () => {
    const res = await studio('PUT', `/galleries/${galleryId}/photos`, { photos: [{ fileId: 'a' }, { fileId: 'x' }] });
    expect(res.statusCode).toBe(400);
    expect(res.json().fileIds).toEqual(['x']);
    const same = { portfolioId, type: 'portfolio_showcase', title: 'Autre', slug: 'elodie-louis' };
    expect((await studio('POST', '/galleries', same)).statusCode).toBe(409);
  });

  it.each(['/galleries', '/portfolios', '/portfolios/slug/weddings'])('keeps %s for the photographer', async (url) => {
    expect((await visit(url)).statusCode).toBe(401);
    expect((await studio('GET', url)).statusCode).toBe(200);
  });

  it('keeps the photos of one tab when two tabs save at once', async () => {
    const save = async (...ids: string[]): Promise<unknown> =>
      studio('PUT', `/galleries/${galleryId}/photos`, { photos: ids.map((fileId) => ({ fileId })) });
    await Promise.all([save('a', 'b'), save('c'), save('b', 'c')]);
    const { data } = (await studio('GET', `/galleries/${galleryId}/images`)).json();
    // Any of them may arrive last, but never a mix
    expect(['a,b', 'c', 'b,c']).toContain(data.map((image: { fileId: string }) => image.fileId).join());
  });

  it('ends with the latest state when published and hidden at once', async () => {
    await Promise.all([publishStory(), publishStory(false)]);
    const { data } = (await studio('GET', `/galleries/${galleryId}`)).json();
    expect(lastPublic()).toEqual(data.isPublished ? ['b', 'a'] : []);
  });

  it('announces after a restart what a crash kept back', async () => {
    await publishStory();
    // Hidden in the database, but the service stopped before saying so
    await mongoose.model('Gallery').updateOne({ id: galleryId }, { isPublished: false });
    expect(lastPublic()).toEqual(['b', 'a']);
    await app.getStories().announceAll();
    expect(lastPublic()).toEqual([]);
  });

  it('hides the photos before a story is deleted', async () => {
    await publishStory();
    publish.mockRejectedValueOnce(new Error('stopped halfway'));
    expect((await studio('DELETE', `/galleries/${galleryId}`)).statusCode).toBe(500);
    // Still there, hidden, so a restart or a second try announces it
    expect((await studio('GET', `/galleries/${galleryId}`)).json().data.isPublished).toBe(false);
    expect((await studio('DELETE', `/galleries/${galleryId}`)).statusCode).toBe(200);
    expect(lastPublic()).toEqual([]);
  });
});
