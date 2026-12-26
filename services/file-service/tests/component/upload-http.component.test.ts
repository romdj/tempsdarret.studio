import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';

/** Uploads a real JPEG as multipart form data, the way a browser does. */
describe('File upload over HTTP', () => {
  let app: FastifyInstance;
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'file-service-'));
    process.env.STORAGE_BASE_PATH = path.join(dir, 'files');
    process.env.ARCHIVE_BASE_PATH = dir;
    const { buildApp } = await import('../../src/main.js');
    ({ app } = await buildApp());
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('stores a multipart JPEG and serves the same bytes back', async () => {
    const jpeg = await sharp({
      create: { width: 40, height: 30, channels: 3, background: '#884422' }
    }).jpeg().toBuffer();
    const form = new FormData();
    form.append('shootId', 'shoot-1');
    form.append('file', new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }), 'photo.jpg');
    const encoded = new Response(form);

    const res = await app.inject({
      method: 'POST',
      url: '/files',
      headers: { 'content-type': encoded.headers.get('content-type') ?? '' },
      payload: Buffer.from(await encoded.arrayBuffer())
    });

    expect(res.json(), res.body).toMatchObject({ success: true, data: { shootId: 'shoot-1' } });

    const download = await app.inject({ method: 'GET', url: `/files/${res.json().data.id}/download` });
    expect(download.statusCode).toBe(200);
    expect(download.rawPayload.length).toBe(jpeg.length);
    expect(download.rawPayload.equals(jpeg)).toBe(true);
  });
});
