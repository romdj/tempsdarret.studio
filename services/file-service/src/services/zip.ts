/* global NodeJS */

import archiver from 'archiver';
import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';

/**
 * Number repeated filenames (photo.jpg, photo-2.jpg): cameras restart their
 * counters, and unzipping would silently overwrite the earlier photo.
 */
function uniqueNames(filenames: string[]): string[] {
  const taken = new Set<string>();
  return filenames.map((filename) => {
    const { name, ext } = path.parse(filename);
    let candidate = `${name}${ext}`;
    for (let n = 2; taken.has(candidate.toLowerCase()); n++) {
      candidate = `${name}-${n}${ext}`;
    }
    taken.add(candidate.toLowerCase());
    return candidate;
  });
}

interface ZipEntry {
  filename: string;
  source: string;
  deleted?: () => Promise<boolean>;
}

export async function writeZip(
  destination: string, entries: ZipEntry[], signal: AbortSignal
): Promise<number> {
  signal.throwIfAborted();
  const temporary = destination + '.tmp';
  const zip = archiver('zip', { store: true });
  const output = createWriteStream(temporary);
  const written = pipeline(zip, output, { signal });
  const append = async (): Promise<void> => {
    let count = 0;
    const names = uniqueNames(entries.map(entry => entry.filename));
    for (const [index, entry] of entries.entries()) {
      signal.throwIfAborted();
      const handle = await fs.open(entry.source, 'r').catch(async (error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT' && await entry.deleted?.()) {return undefined;}
        throw error;
      });
      if (!handle) {continue;}
      const input = handle.createReadStream();
      input.on('error', error => zip.destroy(error));
      try {
        signal.throwIfAborted();
        if (zip.destroyed) {return;}
        const added = once(zip, 'entry', { signal });
        zip.append(input, { name: names[index] });
        await added;
        count++;
      } finally {
        input.destroy();
      }
    }
    if (!count) {throw new Error('All selected files were deleted');}
    await zip.finalize();
  };

  try {
    await Promise.all([written, append()]);
    signal.throwIfAborted();
    await fs.rename(temporary, destination);
    return output.bytesWritten;
  } catch (error) {
    zip.destroy();
    await written.catch(() => undefined);
    await fs.rm(temporary, { force: true });
    throw error;
  }
}
