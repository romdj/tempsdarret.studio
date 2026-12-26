import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import mongoose from 'mongoose';
import { guestEventHandlers } from '../../src/persistence/guests.js';
import { shootEventHandlers } from '../../src/persistence/shoots.js';
import { authHeaders } from '@tempsdarret/shared/auth/testing';

/** What a signed-in client can and cannot reach. */
describe('File access', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const { buildApp } = await import('../../src/main.js');
    ({ app } = await buildApp());
    await app.ready();
  });

  afterAll(async () => { await app?.close(); });

  beforeEach(async () => {
    await shootEventHandlers['shoot.delivered']({ shootId: 'shoot-1' });
    await shootEventHandlers['shoot.delivered']({ shootId: 'shoot-2' });
    const file = (id: string, shootId: string, extra = {}) => ({
      _id: id, shootId, filename: `${id}.jpg`, type: 'jpeg', size: 1, mimeType: 'image/jpeg',
      storagePath: `${id}.jpg`, processingStatus: 'completed', photographerOnly: false, ...extra
    });
    await mongoose.model('File').create([
      file('mine', 'shoot-1'),
      file('theirs', 'shoot-2'),
      file('sidecar', 'shoot-1', { type: 'sidecar', photographerOnly: true })
    ]);
  });

  const asClient = async (
    url: string,
    method: 'GET' | 'POST' | 'DELETE' = 'GET',
    payload?: Record<string, unknown>
  ) => app.inject({
    url,
    method,
    payload,
    headers: await authHeaders({ email: 'emma@example.com', role: 'client', shootIds: ['shoot-1'] })
  });

  it('refuses anyone who is not signed in', async () => {
    for (const url of ['/files', '/files/mine', '/files/mine/download']) {
      expect((await app.inject({ url })).statusCode).toBe(401);
    }
  });

  it('shows a client the photos of their shoot, without editing files', async () => {
    const res = await asClient('/files?shootId=shoot-1');
    expect(res.json().data.map((file: { id: string }) => file.id)).toEqual(['mine']);
  });

  it('keeps everything hidden until the shoot is delivered', async () => {
    await mongoose.model('FileShoot').deleteMany({});
    await shootEventHandlers['shoot.created']({ shootId: 'shoot-1' });
    expect((await asClient('/files?shootId=shoot-1')).statusCode).toBe(403);
    expect((await asClient('/files/mine/download')).statusCode).toBe(404);
    const archive = await asClient('/files/archives', 'POST', { shootId: 'shoot-1', type: 'jpeg' });
    expect(archive.statusCode).toBe(403);
  });

  it('keeps a delivered shoot visible after repeated creation events', async () => {
    await shootEventHandlers['shoot.created']({ shootId: 'shoot-1' });
    await shootEventHandlers['shoot.created']({ shootId: 'shoot-1' });
    expect((await asClient('/files?shootId=shoot-1')).statusCode).toBe(200);
  });

  it('refuses a list that is not limited to one of their shoots', async () => {
    expect((await asClient('/files')).statusCode).toBe(403);
    expect((await asClient('/files?shootId=shoot-2')).statusCode).toBe(403);
  });

  it.each(['theirs', 'sidecar'])('hides the file %s', async (id) => {
    expect((await asClient(`/files/${id}`)).statusCode).toBe(404);
    expect((await asClient(`/files/${id}/download`)).statusCode).toBe(404);
  });

  it('gives a guest the web and print sizes only', async () => {
    await guestEventHandlers['guest.invited']({ shootId: 'shoot-1', guestEmail: 'aunt@example.com' });
    const headers = await authHeaders({ email: 'aunt@example.com', role: 'client', shootIds: [] });
    const get = async (url: string): Promise<string> => {
      const res = await app.inject({ url, headers });
      return `${res.statusCode} ${res.json().error?.code}`;
    };
    // Allowed: these test records have no file on disk, which is a later step
    expect(await get('/files/mine/download?resolution=high')).toBe('404 FILE_DATA_NOT_FOUND');

    expect(await get('/files/mine/download')).toBe('404 FILE_NOT_FOUND');
    expect(await get('/files/theirs/download?resolution=high')).toBe('404 FILE_NOT_FOUND');
    expect(await get('/files/sidecar/download?resolution=high')).toBe('404 FILE_NOT_FOUND');
    expect(await get('/files/mine')).toBe('404 FILE_NOT_FOUND');
    expect(await get('/files?shootId=shoot-1')).toBe('403 FORBIDDEN');
    const zip = await app.inject({
      method: 'POST', url: '/files/archives', headers, payload: { shootId: 'shoot-1', type: 'jpeg' }
    });
    expect(zip.statusCode).toBe(403);
  });

  it('lets guests download a RAW web size but never the RAW original', async () => {
    await mongoose.model('File').updateOne({ _id: 'mine' }, {
      filename: 'mine.nef', type: 'raw', storagePath: 'mine.nef'
    });
    const root = process.env.STORAGE_BASE_PATH!;
    await fs.writeFile(path.join(root, 'mine.nef'), 'original');
    const folder = path.join(root, 'variants', 'mine');
    await fs.mkdir(folder, { recursive: true });
    await sharp({ create: { width: 10, height: 10, channels: 3, background: 'red' } })
      .jpeg().toFile(path.join(folder, 'high.jpg'));
    await guestEventHandlers['guest.invited']({ shootId: 'shoot-1', guestEmail: 'aunt@example.com' });
    const headers = await authHeaders({ email: 'aunt@example.com', role: 'client', shootIds: [] });
    const get = (query: string) => app.inject({ url: '/files/mine/download' + query, headers });
    const web = await get('?resolution=high');
    expect(web.statusCode).toBe(200);
    expect(web.rawPayload).toEqual(await fs.readFile(path.join(folder, 'high.jpg')));
    expect((await get('')).statusCode).toBe(404);
    expect((await get('?resolution=original')).statusCode).toBe(404);
  });

  it('does not let a client delete photos', async () => {
    expect((await asClient('/files/mine', 'DELETE')).statusCode).toBe(403);
  });

  it('refuses an archive of another shoot, or of files smuggled in by id', async () => {
    const other = await asClient('/files/archives', 'POST', { shootId: 'shoot-2', type: 'jpeg' });
    expect(other.statusCode).toBe(403);

    const smuggled = await asClient('/files/archives', 'POST', {
      shootId: 'shoot-1', type: 'complete', fileIds: ['theirs', 'sidecar']
    });
    expect(smuggled.statusCode).toBe(400);
  });
});
