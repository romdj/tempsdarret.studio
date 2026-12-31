import { authHeaders, signIn } from '@tempsdarret/shared/auth/testing';
import { buffer } from 'node:stream/consumers';
import fs from 'node:fs/promises';
import { PassThrough } from 'node:stream';
import type { StatsFs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { config } from '../../src/config/index.js';
import { buildApp } from '../../src/main.js';
import { shootEventHandlers } from '../../src/persistence/shoots.js';

let server: Awaited<ReturnType<typeof buildApp>>;
let dir: string;
const publish = vi.fn();
const archives = () => mongoose.model('Archive');
const start = async () => {
  server = await buildApp({ publish, connect: vi.fn(), disconnect: vi.fn() });
  await signIn(server.app);
};
const post = async (fileIds = ['b', 'a'], email = 'one@example.com') => {
  const res = await server.app.inject({
    method: 'POST', url: '/files/archives', headers: await authHeaders({ email }),
    payload: { shootId: 'shoot', type: 'jpeg', fileIds }
  });
  expect(res.statusCode).toBe(200);
  return res.json().data;
};
const waitFor = async (id: string, status: string) => vi.waitFor(async () => {
  const res = await server.app.inject('/files/archives/' + id);
  expect(res.json().data.status).toBe(status);
  return res.json().data;
}, { timeout: 4000 });

beforeEach(async () => {
  publish.mockClear();
  dir = await fs.mkdtemp(path.join(tmpdir(), 'zip-'));
  config.storage.basePath = config.archive.basePath = dir;
  await shootEventHandlers['shoot.created']({ shootId: 'shoot', title: 'Été/A\\B' });
  await shootEventHandlers['shoot.delivered']({ shootId: 'shoot' });
  await start();
  for (const id of ['a', 'b']) {
    await fs.writeFile(path.join(dir, id), Buffer.from([0, 255, id.charCodeAt(0)]));
    await mongoose.model('File').create({
      _id: id, shootId: 'shoot', filename: id + '.jpg', storagePath: id,
      type: 'jpeg', size: 3, mimeType: 'image/jpeg', processingStatus: 'completed'
    });
  }
});

afterEach(async () => {
  vi.restoreAllMocks();
  await server.app.close();
  await fs.rm(dir, { recursive: true, force: true });
});

it('keeps the selection private and resumes with the same ETag', async () => {
  const job = await post();
  expect(job.status).toBe('pending');
  expect(job).not.toHaveProperty('fileIds');
  expect(job).not.toHaveProperty('expiresAt');
  const ready = await waitFor(job.id, 'completed');
  expect(ready).not.toHaveProperty('requestedBy');
  const full = await server.app.inject(job.downloadUrl);
  expect(full.headers['content-disposition']).toContain("filename*=UTF-8''%C3%89t%C3%A9_A_B-jpeg.zip");
  expect(full.headers.etag).toBeTruthy();
  expect((await archives().findById(job.id))?.fileIds).toEqual(['b', 'a']);
  const mid = Math.floor(ready.size / 2);
  const rest = await server.app.inject({
    url: job.downloadUrl, headers: { range: 'bytes=' + mid + '-', 'if-range': String(full.headers.etag) }
  });
  expect(rest.statusCode).toBe(206);
  expect(rest.rawPayload).toEqual(full.rawPayload.subarray(mid));
  const stream = await server.services.archiveService.createArchiveDownloadStream(job.id);
  await archives().updateOne({ _id: job.id }, { expiresAt: new Date(0) });
  expect(await server.services.archiveService.cleanupExpiredArchives()).toBe(1);
  expect(await buffer(stream)).toEqual(full.rawPayload);
});

it('shares simultaneous requests, remembers distinct emails and expires seven days after ready', async () => {
  const [first, second] = await Promise.all([post(), post(['a', 'b'], 'two@example.com')]);
  expect(first.id).toBe(second.id);
  expect((await post()).id).toBe(first.id);
  const ready = await waitFor(first.id, 'completed');
  expect((await post()).id).toBe(first.id);
  expect(await archives().countDocuments()).toBe(1);
  const data = await vi.waitFor(() => {
    const events = publish.mock.calls.filter(([, event]) => event.eventType === 'archive.ready');
    expect(events).toHaveLength(1);
    return events[0][1].data;
  });
  expect(data.requestedBy.sort()).toEqual(['one@example.com', 'two@example.com']);
  expect(data.shootTitle).toBe('Été/A\\B');
  expect(Date.parse(ready.expiresAt) - Date.parse(data.readyAt)).toBe(7 * 86400000);
  await archives().updateOne({ _id: first.id }, { expiresAt: new Date(0) });
  expect((await post()).id).not.toBe(first.id);
});

it('fails with NO_SPACE including the margin and permits a retry', async () => {
  vi.spyOn(fs, 'statfs').mockResolvedValueOnce({ bsize: 1, bavail: 6 } as StatsFs);
  const job = await post();
  expect((await waitFor(job.id, 'failed')).failureCode).toBe('NO_SPACE');
  const retry = await post();
  expect(retry.id).not.toBe(job.id);
  await waitFor(retry.id, 'completed');
});

it('fails when an original is missing on disk', async () => {
  await fs.unlink(path.join(dir, 'a'));
  await waitFor((await post()).id, 'failed');
});

it.each([{ deleted: ['a'] }, { deleted: ['a', 'b'] }])('recovers interrupted work and skips deleted files (%s)', async ({ deleted }) => {
  await server.app.close();
  await mongoose.model('File').deleteMany({ _id: { $in: deleted } });
  await archives().create({
    _id: 'old', shootId: 'shoot', type: 'jpeg', status: 'processing',
    size: 0, downloadUrl: '/files/archives/old/download', fileIds: ['a', 'b'], requestedBy: []
  });
  const folder = path.join(dir, 'archives');
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(path.join(folder, 'old.zip.tmp'), 'incomplete');
  await start();
  await waitFor('old', deleted.length === 2 ? 'failed' : 'completed');
  expect(await fs.readdir(folder)).toEqual(deleted.length === 2 ? [] : ['old.zip']);
  expect(publish).not.toHaveBeenCalled();
});

it('closes during writing, removes the partial ZIP and resumes on restart', async () => {
  const input = new PassThrough();
  vi.spyOn(fs, 'open').mockResolvedValueOnce({ createReadStream: () => input } as unknown as fs.FileHandle);
  const job = await post();
  await vi.waitFor(() => expect(input.readableFlowing).toBe(true));
  expect((await server.app.inject(job.downloadUrl)).json().error.code).toBe('ARCHIVE_NOT_READY');
  expect(await server.services.archiveService.cleanupExpiredArchives()).toBe(0);
  await server.app.close();
  expect((await archives().findById(job.id))?.status).toBe('pending');
  expect(await fs.readdir(path.join(dir, 'archives'))).toEqual([]);
  await start();
  await waitFor(job.id, 'completed');
});

const remove = async (id: string): Promise<number> =>
  (await server.app.inject({ method: 'DELETE', url: '/files/' + id })).statusCode;

it('takes back a finished ZIP when one of its photos is deleted, and no other', async () => {
  const both = await post();
  const other = await post(['b']);
  await waitFor(both.id, 'completed');
  await waitFor(other.id, 'completed');

  expect(await remove('a')).toBe(200);

  expect((await server.app.inject(both.downloadUrl)).statusCode).toBe(404);
  expect((await server.app.inject(other.downloadUrl)).statusCode).toBe(200);
  expect(await fs.readdir(path.join(dir, 'archives'))).toEqual([other.id + '.zip']);
});

it('writes a ZIP again when one of its photos is deleted meanwhile', async () => {
  const input = new PassThrough();
  vi.spyOn(fs, 'open').mockResolvedValueOnce({ createReadStream: () => input } as unknown as fs.FileHandle);
  const job = await post(['a', 'b']);
  await vi.waitFor(() => expect(input.readableFlowing).toBe(true));
  expect(await remove('a')).toBe(200);
  input.end('photo a');
  await waitFor(job.id, 'completed');
  const zip = (await server.app.inject(job.downloadUrl)).rawPayload;
  expect(zip.includes('b.jpg')).toBe(true);
  expect(zip.includes('a.jpg')).toBe(false);
  await vi.waitFor(() => {
    expect(publish.mock.calls.filter(([, event]) => event.eventType === 'archive.ready')).toHaveLength(1);
  });
});

it('keeps a photo listed when the disk refuses to delete it, so it can be deleted again', async () => {
  vi.spyOn(fs, 'rm').mockRejectedValueOnce(Object.assign(new Error('busy'), { code: 'EBUSY' }));
  expect(await remove('a')).toBe(500);
  // Out of the gallery already
  expect(publish.mock.calls.map(([, event]) => event.eventType)).toContain('file.deleted');
  expect((await server.app.inject('/files/a')).json().data.processingStatus).toBe('failed');

  expect(await remove('a')).toBe(200);
  expect((await server.app.inject('/files/a')).statusCode).toBe(404);
  expect(await fs.readdir(dir)).not.toContain('a');
});
