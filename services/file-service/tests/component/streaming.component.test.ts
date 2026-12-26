import { authHeaders, signIn } from '@tempsdarret/shared/auth/testing';
import type { Dirent } from 'node:fs';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { PassThrough } from 'node:stream';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ExifTool } from 'exiftool-vendored';
import mongoose from 'mongoose';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/main.js';
import { config } from '../../src/config/index.js';
import { shootEventHandlers } from '../../src/persistence/shoots.js';

let server: Awaited<ReturnType<typeof buildApp>>;
let dir: string;
const publish = vi.fn();
const start = async () => {
  server = await buildApp({ publish, connect: vi.fn(), disconnect: vi.fn() });
  await signIn(server.app);
};

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'uploads-'));
  config.storage.basePath = dir;
  config.archive.basePath = dir;
  config.storage.maxFileSize = 10;
  config.processing.concurrency = 2;
  await shootEventHandlers['shoot.created']({ shootId: 'shoot' });
  await start();
});

afterEach(async () => {
  await server.app.close();
  await rm(dir, { recursive: true, force: true });
});

async function upload(contents: string[], late?: string) {
  const form = new FormData();
  if (late !== 'shootId') {form.append('shootId', 'shoot');}
  form.append('tags', 'portrait');
  contents.forEach((value, i) => form.append('file', new Blob([value]), i + '.nef'));
  if (late) {form.append(late, 'shoot');}
  const encoded = new Response(form);
  return server.app.inject({
    method: 'POST', url: '/files',
    headers: { 'content-type': encoded.headers.get('content-type')! },
    payload: Buffer.from(await encoded.arrayBuffer())
  });
}

it('ends the RAW reader when the app closes', async () => {
  const read = vi.spyOn(ExifTool.prototype, 'read');
  try {
    await upload(['abc']);
    await vi.waitFor(() => expect(read).toHaveBeenCalled());
    await server.app.close();
    expect(read.mock.contexts[0].ended).toBe(true);
    expect(read.mock.contexts[0].pids).toEqual([]);
  } finally {
    read.mockRestore();
  }
});

it('stores every file with its byte count and tags', async () => {
  const res = await upload(['abc', 'é']);
  expect(res.statusCode).toBe(201);
  expect(res.json()).toMatchObject({ success: true, data: [
    { filename: '0.nef', size: 3, tags: ['portrait'] }, { filename: '1.nef', size: 2, tags: ['portrait'] }
  ] });
});

it.each(['shootId', 'tags'])('rejects a late %s', async (field) => {
  const res = await upload(['abc'], field);
  expect(res.statusCode).toBe(400);
  expect(res.json().error.code).toBe('SHOOT_ID_FIRST');
});

it('rejects a form without files', async () => {
  const res = await upload([]);
  expect(res.statusCode).toBe(400);
  expect(res.json().error.code).toBe('INVALID_FILE');
});

it('keeps complete files on both sides of an oversized file', async () => {
  const res = await upload(['0123456789', '01234567890', 'xyz']);
  expect(res.statusCode).toBe(207);
  expect(res.json()).toMatchObject({ success: false, data: [{ size: 10 }, { size: 3 }],
    failed: [{ filename: '1.nef', code: 'FILE_TOO_LARGE' }] });
  expect(await mongoose.model('File').countDocuments()).toBe(2);
  expect(await files()).toHaveLength(2);
});

it('returns 413 when all files exceed the limit', async () => {
  const res = await upload(['01234567890']);
  expect(res.statusCode).toBe(413);
  expect(res.json()).toEqual({ success: false, data: [], failed: [{ filename: '0.nef', code: 'FILE_TOO_LARGE' }] });
  expect(await files()).toEqual([]);
});

it('serves exact ranges and validates If-Range', async () => {
  const body = '0123456789';
  const [file] = (await upload([body])).json().data;
  const url = `/files/${file.id}/download`;
  const { etag } = (await server.app.inject(url)).headers;
  expect(etag).toContain(file.id);
  const plain = await server.app.inject({ url, headers: { range: 'bytes=1-3' } });
  expect(plain.statusCode).toBe(206);
  expect(plain.body).toBe('123');
  for (const [range, status, bytes, contentRange] of [
    ['bytes=0-0', 206, '0', '0-0'], ['bytes=2-4', 206, '234', '2-4'],
    ['bytes=7-', 206, '789', '7-9'], ['bytes=8-99', 206, '89', '8-9'],
    ['bytes=-2', 206, '89', '8-9'], ['bytes=-20', 206, body, '0-9'],
    ['bytes=10-', 416, '', '*'], ['bytes=-0', 416, '', '*'], ['bytes=5-4', 416, '', '*'],
    ['bytes=1-2,4-5', 200, body], ['bytes=-', 200, body], ['bytes=a-2', 200, body],
    ['items=1-2', 200, body], ['bytes=3-4x', 200, body]
  ] as const) {
    const res = await server.app.inject({ url, headers: { range, 'if-range': etag } });
    expect(res.statusCode, range).toBe(status);
    expect(res.rawPayload).toEqual(Buffer.from(bytes));
    expect(res.headers['content-range']).toBe(contentRange && `bytes ${contentRange}/10`);
  }
  const stale = await server.app.inject({ url, headers: { range: 'bytes=2-', 'if-range': '"old"' } });
  expect(stale.statusCode).toBe(200);
  expect(stale.body).toBe(body);
});

it('keeps the configured limit while draining a backlog', async () => {
  await server.app.close();
  const previous = config.processing.concurrency;
  config.processing.concurrency = 3;
  let active = 0;
  let peak = 0;
  try {
    await start();
    vi.spyOn(server.services.processingService, 'processFile').mockImplementation(async () => {
      peak = Math.max(peak, ++active);
      await new Promise(resolve => setTimeout(resolve, 25));
      active--;
      return {};
    });
    const res = await upload(Array(12).fill('abc'));
    expect(res.statusCode).toBe(201);
    await vi.waitFor(async () => {
      expect(await mongoose.model('File').countDocuments({ processingStatus: 'completed' })).toBe(12);
    }, { timeout: 5000 });
    expect(peak).toBe(3);
  } finally {
    config.processing.concurrency = previous;
  }
});

it('recovers interrupted work, limits concurrency and waits on close without announcing deleted files', async () => {
  const { data } = (await upload(['a', 'b', 'c', 'd'])).json();
  await server.app.close();
  const model = mongoose.model('File');
  await model.updateMany({}, { processingStatus: 'processing' });
  publish.mockClear();
  const { ProcessingService } = await import('../../src/services/ProcessingService.js');
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const processFile = vi.spyOn(ProcessingService.prototype, 'processFile').mockImplementation(async () => {
    await gate;
    return {};
  });
  try {
    await start();
    await vi.waitFor(() => expect(processFile).toHaveBeenCalledTimes(2));
    expect(await model.countDocuments({ processingStatus: 'pending' })).toBe(2);
    const id = processFile.mock.calls[0][0].id;
    await server.services.fileService.deleteFile(id);
    const lateVariant = path.join(dir, 'variants', id, 'thumb.jpg');
    await mkdir(path.dirname(lateVariant), { recursive: true });
    await writeFile(lateVariant, '');
    const closed = vi.fn();
    const closing = server.app.close().then(closed);
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(closed).not.toHaveBeenCalled();
    release();
    await closing;
    expect((await files()).map(entry => entry.name)).not.toContain('thumb.jpg');
    expect(processFile).toHaveBeenCalledTimes(2);
    const processed = publish.mock.calls.filter(([, event]) => event.eventType === 'file.processed');
    expect(processed.map(([, event]) => event.data.fileId)).toEqual([processFile.mock.calls[1][0].id]);
    await start();
    await vi.waitFor(async () => expect(await model.countDocuments({ processingStatus: 'completed' })).toBe(data.length - 1));
  } finally {
    release();
    processFile.mockRestore();
  }
});

async function files(): Promise<Dirent[]> {
  return (await readdir(dir, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile());
}

it('removes only stale temporary uploads', async () => {
  for (const name of ['.one.upload', '.two.upload', 'photo.nef']) {
    const file = path.join(dir, name);
    await writeFile(file, '');
    if (name !== '.two.upload') {await utimes(file, 0, 0);}
  }
  await server.services.storageService.cleanupTemporaryFiles();
  expect((await files()).map(entry => entry.name).sort()).toEqual(['.two.upload', 'photo.nef']);
});

async function socketUpload(skip: () => never, shootId = 'shoot') {
  config.storage.maxFileSize = 1024 ** 3;
  let address: string;
  try {
    address = await server.app.listen({ host: '127.0.0.1', port: 0 });
  } catch (error) {
    if (['EPERM', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '')) {skip();}
    throw error;
  }
  const req = request(address + '/files', { method: 'POST', headers: {
    ...await authHeaders(), 'content-type': 'multipart/form-data; boundary=photo'
  } });
  req.write('--photo\r\nContent-Disposition: form-data; name="shootId"\r\n\r\n' + shootId + '\r\n' +
    '--photo\r\nContent-Disposition: form-data; name="file"; filename="photo.nef"\r\n\r\n');
  return req;
}

it('discards a multipart body that ends before the file boundary', async () => {
  const res = await server.app.inject({
    method: 'POST', url: '/files',
    headers: { 'content-type': 'multipart/form-data; boundary=test' },
    payload: '--test\r\nContent-Disposition: form-data; name="shootId"\r\n\r\nshoot\r\n' +
      '--test\r\nContent-Disposition: form-data; name="file"; filename="photo.nef"\r\n\r\nabc'
  });
  expect(res.statusCode).toBe(207);
  expect(await files()).toEqual([]);
  expect(await mongoose.model('File').countDocuments()).toBe(0);
});

it('discards a broken stream and keeps earlier uploads', async () => {
  const { fileService } = server.services;
  const first = (await upload(['first'])).json().data[0];
  const input = new PassThrough();
  const saving = fileService.uploadFile({
    fileData: input, shootId: 'shoot', originalName: 'second.nef', mimeType: 'image/x-nikon-nef'
  });
  input.write('partial');
  await vi.waitFor(async () => expect(await files()).toHaveLength(2));
  input.destroy(new Error('Disconnected'));
  await expect(saving).rejects.toThrow('Disconnected');
  expect((await files()).map(entry => entry.name)).toEqual([path.basename(first.storagePath)]);
  expect(await mongoose.model('File').countDocuments()).toBe(1);
});

it('removes an interrupted upload without saving a record', async ({ skip }) => {
  const req = await socketUpload(skip);
  req.on('error', () => undefined);
  req.write(Buffer.alloc(65536));
  try {
    await vi.waitFor(async () => expect(await files()).toHaveLength(1));
  } finally {
    req.destroy();
  }
  await vi.waitFor(async () => expect(await files()).toEqual([]));
  expect(await mongoose.model('File').countDocuments()).toBe(0);
});

it('streams 900 MiB over HTTP without holding it in memory', async ({ skip }) => {
  const req = await socketUpload(skip);
  const block = Buffer.alloc(64 * 1024, 42);
  const memory = () => {
    const { external, arrayBuffers } = process.memoryUsage();
    return external + arrayBuffers;
  };
  const baseline = memory();
  let peak = baseline;
  const sample = setInterval(() => { peak = Math.max(peak, memory()); }, 5);
  try {
    const response = once(req, 'response');
    for (let i = 0; i < 900 * 16; i++) {
      if (!req.write(block)) {await once(req, 'drain');}
    }
    req.end('\r\n--photo--\r\n');
    const [res] = await response;
    let result = '';
    for await (const part of res) {result += part;}
    expect(res.statusCode).toBe(201);
    expect(JSON.parse(result).data[0].size).toBe(900 * 1024 ** 2);
    // Buffers wait for garbage collection, so the peak varies but stays far below the file
    expect(Math.max(peak, memory()) - baseline).toBeLessThan(250 * 1024 ** 2);
  } finally {
    clearInterval(sample);
    req.destroy();
  }
});

it('lets a refused upload finish sending instead of hanging', async ({ skip }) => {
  const req = await socketUpload(skip, 'missing');
  const response = once(req, 'response');
  const block = Buffer.alloc(1024 * 1024);
  for (let i = 0; i < 30; i++) {
    if (!req.write(block)) {await once(req, 'drain');}
  }
  req.end('\r\n--photo--\r\n');
  const [res] = await response;
  res.resume();
  expect(res.statusCode).toBe(404);
  await once(res, 'end');
});
