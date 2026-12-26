import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { writeZip } from '../../src/services/zip.js';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'archive-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

it('stores each original in order, numbering repeated names', async () => {
  const entries = ['b', 'a'].map(id => ({ filename: 'photo.jpg', source: path.join(dir, id) }));
  const zip = path.join(dir, 'photos.zip');
  for (const [index, entry] of entries.entries()) {
    await writeFile(entry.source, Buffer.from([0, 255, index]));
  }
  await writeZip(zip, entries, new AbortController().signal);
  expect((await readFile(zip)).readUInt16LE(8)).toBe(0);
  const names = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).trim().split('\n');
  expect(names).toEqual(['photo.jpg', 'photo-2.jpg']);
  for (const [index, name] of names.entries()) {
    expect(execFileSync('unzip', ['-p', zip, name])).toEqual(await readFile(entries[index].source));
  }
});

it('reports the missing original and removes partial output', async () => {
  const zip = path.join(dir, 'photos.zip');
  const entries = [{ filename: 'lost.jpg', source: path.join(dir, 'lost') }];
  await expect(writeZip(zip, entries, new AbortController().signal)).rejects.toThrow('ENOENT');
  await expect(readFile(zip + '.tmp')).rejects.toThrow('ENOENT');
});

it('stops a stalled input and removes the unfinished ZIP', async () => {
  const controller = new AbortController();
  const input = new PassThrough();
  const zip = path.join(dir, 'photos.zip');
  const open = vi.spyOn(fs, 'open').mockResolvedValueOnce({
    createReadStream: () => input
  } as unknown as fs.FileHandle);
  try {
    const writing = writeZip(zip, [{ filename: 'photo.jpg', source: 'photo' }], controller.signal);
    await vi.waitFor(() => expect(input.readableFlowing).toBe(true));
    controller.abort();
    await expect(writing).rejects.toThrow();
    expect(input.destroyed).toBe(true);
    expect(await fs.readdir(dir)).toEqual([]);
  } finally {
    open.mockRestore();
  }
});

it('skips an original deleted while earlier entries were being written', async () => {
  const zip = path.join(dir, 'photos.zip');
  const source = path.join(dir, 'photo');
  await writeFile(source, 'original');
  await writeZip(zip, [
    { filename: 'photo.jpg', source },
    { filename: 'gone.jpg', source: source + '-gone', deleted: async () => true }
  ], new AbortController().signal);
  expect(execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).trim()).toBe('photo.jpg');
});
