import { authHeaders, signIn } from '@tempsdarret/shared/auth/testing';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { config } from '../../src/config/index.js';
import { buildApp } from '../../src/main.js';
import { guestEventHandlers } from '../../src/persistence/guests.js';
import { portfolioEventHandlers } from '../../src/persistence/public-photos.js';
import { shootEventHandlers } from '../../src/persistence/shoots.js';

let server: Awaited<ReturnType<typeof buildApp>>;
let dir: string;
const publish = vi.fn();

const start = async (): Promise<void> => {
  server = await buildApp({ publish, connect: vi.fn(), disconnect: vi.fn() });
  await signIn(server.app);
};
const store = async (id: string, shootId: string): Promise<void> => {
  await fs.mkdir(path.join(dir, 'variants', id), { recursive: true });
  await fs.writeFile(path.join(dir, 'variants', id, 'thumb.jpg'), 'thumb');
  await fs.writeFile(path.join(dir, id), id);
  await mongoose.model('File').create({
    _id: id, shootId, filename: `${id}.jpg`, storagePath: id,
    type: 'jpeg', size: 1, mimeType: 'image/jpeg', processingStatus: 'completed'
  });
};
const filesOnDisk = async (): Promise<string[]> => {
  const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true });
  return entries.filter(entry => entry.isFile()).map(entry => entry.name).sort();
};
const upload = async (shootId = 'shoot'): Promise<number> => (await server.app.inject({
  method: 'POST', url: '/files', headers: { 'content-type': 'multipart/form-data; boundary=x' },
  payload: '--x\r\nContent-Disposition: form-data; name="shootId"\r\n\r\n' + shootId + '\r\n' +
    '--x\r\nContent-Disposition: form-data; name="file"; filename="late.jpg"\r\n' +
    'Content-Type: image/jpeg\r\n\r\nphoto\r\n--x--\r\n'
})).statusCode;

beforeEach(async () => {
  publish.mockReset();
  dir = await fs.mkdtemp(path.join(tmpdir(), 'deletion-'));
  config.storage.basePath = config.archive.basePath = dir;
  for (const shootId of ['shoot', 'other']) {
    await shootEventHandlers['shoot.created']({ shootId, title: 'Emma & Louis' });
    await shootEventHandlers['shoot.delivered']({ shootId });
  }
  await start();
  await store('a', 'shoot');
  await store('b', 'shoot');
  await store('c', 'other');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await server.app.close();
  await fs.rm(dir, { recursive: true, force: true });
});

it('removes the photos, web sizes and ZIPs of a deleted shoot, and nothing else', async () => {
  const client = await authHeaders({ email: 'emma@example.com', role: 'client', shootIds: ['shoot', 'other'] });
  await guestEventHandlers['guest.invited']({ shootId: 'shoot', guestEmail: 'aunt@example.com' });
  const guest = await authHeaders({ email: 'aunt@example.com', role: 'client' });
  const job = (await server.app.inject({
    method: 'POST', url: '/files/archives', headers: client, payload: { shootId: 'shoot', type: 'jpeg' }
  })).json().data;
  await vi.waitFor(async () => {
    expect((await server.app.inject({ url: job.downloadUrl, headers: client })).statusCode).toBe(200);
  }, { timeout: 4000 });

  await shootEventHandlers['shoot.deleted']({ shootId: 'shoot' });

  // At once, before the disk is cleaned
  for (const [url, headers] of [
    ['/files/a/download', client], ['/files/a/download?resolution=thumb', guest], [job.downloadUrl, client]
  ] as const) {
    expect((await server.app.inject({ url, headers })).statusCode, url).toBe(404);
  }
  await vi.waitFor(async () => expect(await filesOnDisk()).toEqual(['c', 'thumb.jpg']), { timeout: 4000 });
  await vi.waitFor(async () => {
    expect(await mongoose.model('File').countDocuments({ shootId: 'shoot' })).toBe(0);
    expect(await mongoose.model('Archive').countDocuments({ shootId: 'shoot' })).toBe(0);
  });
  expect((await server.app.inject({ url: '/files/c/download', headers: client })).statusCode).toBe(200);
});

it('shows visitors the web sizes of published photos and nothing else', async () => {
  // signIn() signs every request in, so a visitor sends an empty token
  const visit = async (url: string, extra = {}) =>
    server.app.inject({ url, headers: { authorization: '', ...extra } });
  expect((await visit('/files/a/public?resolution=thumb')).statusCode).toBe(404);

  await portfolioEventHandlers['gallery.public-photos']({ galleryId: 'g', fileIds: ['a', 'c'] });

  const photo = await visit('/files/a/public?resolution=thumb');
  expect(photo.statusCode).toBe(200);
  expect(photo.body).toBe('thumb');
  expect(photo.headers).toMatchObject({ 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=3600' });
  const again = await visit('/files/a/public?resolution=thumb', { 'if-none-match': photo.headers.etag });
  expect(again.statusCode).toBe(304);
  for (const url of [
    '/files/b/public?resolution=thumb', '/files/a/public?resolution=original', '/files/a/public?resolution=../a'
  ]) {
    expect((await visit(url)).statusCode, url).toBe(404);
  }
  expect((await visit('/files/a/download?resolution=thumb')).statusCode).toBe(401);

  await portfolioEventHandlers['gallery.public-photos']({ galleryId: 'g', fileIds: ['c'] });
  expect((await visit('/files/a/public?resolution=thumb')).statusCode).toBe(404);
  await portfolioEventHandlers['gallery.public-photos']({ galleryId: 'g', fileIds: [] });
  expect((await visit('/files/c/public?resolution=thumb')).statusCode).toBe(404);
});

it('accepts photos for the public site without a shoot', async () => {
  expect(await upload('website')).toBe(201);
});

it('finishes after a restart, and tries again when the disk refuses', async () => {
  await server.app.close();
  await shootEventHandlers['shoot.deleted']({ shootId: 'shoot' });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const rm = vi.spyOn(fs, 'rm').mockRejectedValueOnce(Object.assign(new Error('busy'), { code: 'EBUSY' }));
  await start();
  await vi.waitFor(() => expect(rm).toHaveBeenCalled(), { timeout: 4000 });
  await server.app.close();
  expect(await filesOnDisk()).toContain('a');
  await start();
  await vi.waitFor(async () => expect(await filesOnDisk()).toEqual(['c', 'thumb.jpg']), { timeout: 4000 });
});

it('stays deleted when older events arrive late', async () => {
  await shootEventHandlers['shoot.deleted']({ shootId: 'shoot' });
  await shootEventHandlers['shoot.created']({ shootId: 'shoot', title: 'Emma & Louis' });
  await shootEventHandlers['shoot.delivered']({ shootId: 'shoot' });
  await guestEventHandlers['guest.invited']({ shootId: 'shoot', guestEmail: 'aunt@example.com' });
  expect(await mongoose.model('Guest').countDocuments({ shootId: 'shoot' })).toBe(0);
  expect(await upload()).toBe(404);
});

it('does not keep a photo that was still uploading', async () => {
  const save = server.services.fileService.uploadFile.bind(server.services.fileService);
  vi.spyOn(server.services.fileService, 'uploadFile').mockImplementation(async (data) => {
    const file = await save(data);
    await shootEventHandlers['shoot.deleted']({ shootId: 'shoot' });
    await vi.waitFor(async () => expect(await filesOnDisk()).toEqual(['c', 'thumb.jpg']), { timeout: 4000 });
    await store('late', 'shoot');
    return { ...file, id: 'late' };
  });
  expect(await upload()).toBe(404);
  expect(await filesOnDisk()).toEqual(['c', 'thumb.jpg']);
});
