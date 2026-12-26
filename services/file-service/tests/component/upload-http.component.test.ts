import { shootEventHandlers } from '../../src/persistence/shoots.js';
import mongoose from 'mongoose';
import { authHeaders, signIn } from '@tempsdarret/shared/auth/testing';
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';

/** Uploads a real JPEG as multipart form data, the way a browser does. */
describe('File upload over HTTP', () => {
  let app: FastifyInstance;
  let dir: string;
  const events: { topic: string; event: Record<string, unknown> }[] = [];

  const postPhoto = async (jpeg: Buffer, name: string, shootId: string, headers = {}) => {
    const form = new FormData();
    form.append('shootId', shootId);
    form.append('studioId', 'b');
    form.append('file', new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }), name);
    const encoded = new Response(form);
    return app.inject({
      method: 'POST',
      url: '/files',
      headers: { ...headers, 'content-type': encoded.headers.get('content-type') ?? '' },
      payload: Buffer.from(await encoded.arrayBuffer())
    });
  };

  const upload = async (jpeg: Buffer, name = 'photo.jpg'): Promise<string> => {
    const res = await postPhoto(jpeg, name, 'shoot-1');
    expect(res.json(), res.body).toMatchObject({ success: true, data: { shootId: 'shoot-1' } });
    return res.json().data.id as string;
  };

  const jpegOf = (width: number, height: number, orientation?: number): Promise<Buffer> =>
    sharp({ create: { width, height, channels: 3, background: '#884422' } })
      .withMetadata(orientation ? { orientation } : {})
      .jpeg()
      .toBuffer();

  const processed = async (fileId: string): Promise<Record<string, unknown>> =>
    vi.waitFor(async () => {
      const file = (await app.inject({ method: 'GET', url: `/files/${fileId}` })).json().data;
      expect(file.processingStatus).toBe('completed');
      return file as Record<string, unknown>;
    }, { timeout: 10000 });

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'file-service-'));
    process.env.STORAGE_BASE_PATH = path.join(dir, 'files');
    process.env.ARCHIVE_BASE_PATH = dir;
    const { buildApp } = await import('../../src/main.js');
    ({ app } = await buildApp({
      publish: async (topic, event) => { events.push({ topic, event }); },
      connect: async () => undefined,
      disconnect: async () => undefined
    }));
    await app.ready();
    await signIn(app);
  });

  beforeEach(async () => {
    await shootEventHandlers['shoot.created']({ shootId: 'shoot-1', studioId: 'tempsdarret' });
  });

  afterAll(async () => {
    await app?.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('hides another studio’s photos and ZIPs and leaves storage unchanged', async () => {
    const jpeg = await jpegOf(40, 30);
    const fileId = await upload(jpeg);
    await processed(fileId);
    const payload = { shootId: 'shoot-1', type: 'jpeg', studioId: 'b' };
    const created = await app.inject({ method: 'POST', url: '/files/archives', payload });
    const archive = `/files/archives/${created.json().data.id}`;
    const file = `/files/${fileId}`;
    const zip = await vi.waitFor(async () => {
      const res = await app.inject(`${archive}/download`);
      expect(res.statusCode).toBe(200);
      return res.rawPayload;
    });
    const contents = async () => (await readdir(dir, { recursive: true })).sort();
    const before = await contents();
    const headers = await authHeaders({ studioId: 'b' });
    for (const url of ['/files', '/files?shootId=shoot-1&studioId=tempsdarret']) {
      const list = await app.inject({ url, headers });
      expect(list.json()).toMatchObject({ data: [], pagination: { total: 0 } });
    }
    for (const url of [file, `${file}/download`, `${file}/download?resolution=high`, archive, `${archive}/download`]) {
      expect((await app.inject({ url, headers })).statusCode).toBe(404);
    }
    for (const shootId of ['shoot-1', 'unknown']) {
      expect((await postPhoto(jpeg, 'extra.jpg', shootId, headers)).statusCode).toBe(404);
      const res = await app.inject({
        method: 'POST', url: '/files/archives', headers, payload: { ...payload, shootId }
      });
      expect(res.statusCode).toBe(404);
    }
    expect((await app.inject({ method: 'DELETE', url: file, headers })).statusCode).toBe(404);
    expect(await contents()).toEqual(before);
    for (const model of ['File', 'Archive']) {
      const records = await mongoose.model(model).find().lean();
      expect(records).toMatchObject([{ studioId: 'tempsdarret' }]);
    }
    expect((await app.inject(`${file}/download`)).rawPayload).toEqual(jpeg);
    expect((await app.inject(`${archive}/download`)).rawPayload).toEqual(zip);
  });

  it('stores a multipart JPEG and serves the same bytes back', async () => {
    const jpeg = await jpegOf(40, 30);
    const fileId = await upload(jpeg);

    const download = await app.inject({ method: 'GET', url: `/files/${fileId}/download` });
    expect(download.statusCode).toBe(200);
    expect(download.rawPayload.length).toBe(jpeg.length);
    expect(download.rawPayload.equals(jpeg)).toBe(true);
  });
  it('makes upright web sizes of an uploaded photo', async () => {
    // Orientation 6: a portrait shot stored sideways, as cameras do.
    const fileId = await upload(await jpegOf(3000, 2000, 6));

    const file = await processed(fileId);
    expect(file['thumbnailUrl']).toBe(`/files/${fileId}/download?resolution=thumb`);

    const sizes = { thumb: 400, medium: 1200, high: 2400 };
    for (const [resolution, longest] of Object.entries(sizes)) {
      const res = await app.inject({
        method: 'GET',
        url: `/files/${fileId}/download?resolution=${resolution}`
      });
      expect(res.statusCode).toBe(200);
      const { width, height } = await sharp(res.rawPayload).metadata();
      expect(height).toBe(longest);
      expect(width).toBeLessThan(longest);
    }
  });

  it('tells the other services which shoot a ready photo belongs to', async () => {
    const fileId = await upload(await jpegOf(60, 40));
    await processed(fileId);

    await vi.waitFor(() => {
      const mine = events.filter(({ event }) =>
        (event['data'] as Record<string, unknown>)['fileId'] === fileId);
      expect(mine.map(({ topic, event }) => [topic, event['eventType']])).toEqual([
        ['files', 'file.uploaded'],
        ['files', 'file.processed']
      ]);
      expect(mine[1]?.event['data']).toMatchObject({
        shootId: 'shoot-1',
        filename: expect.any(String),
        fileType: 'jpeg',
        width: 60,
        height: 40,
        processingStatus: 'completed'
      });
    });
  });

  it('marks a photo that cannot be read as failed', async () => {
    const fileId = await upload(Buffer.from('not a jpeg'));

    await vi.waitFor(async () => {
      const res = await app.inject({ method: 'GET', url: `/files/${fileId}` });
      expect(res.json().data.processingStatus).toBe('failed');
    }, { timeout: 10000 });
  });

  it('downloads a whole gallery, keeping photos that share a filename', async () => {
    await upload(await jpegOf(50, 40), 'DSC_0001.jpg');
    await upload(await jpegOf(40, 50), 'DSC_0001.jpg');

    const created = await app.inject({
      method: 'POST',
      url: '/files/archives',
      payload: { shootId: 'shoot-1', type: 'jpeg' }
    });
    const { id } = created.json().data;

    const zip = await vi.waitFor(async () => {
      const res = await app.inject({ method: 'GET', url: `/files/archives/${id}/download` });
      expect(res.statusCode).toBe(200);
      return res.rawPayload;
    }, { timeout: 10000 });

    expect(zip.subarray(0, 2).toString()).toBe('PK');
    const listing = zip.toString('latin1');
    expect(listing).toContain('DSC_0001.jpg');
    expect(listing).toContain('DSC_0001-2.jpg');
  });
});
