import fs from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import type { Model } from 'mongoose';
import { removeGuestsOf } from '../persistence/guests.js';
import { findShootToClean, markCleaned } from '../persistence/shoots.js';
import type { FileDocument } from '../shared/contracts/files.mongoose.js';
import type { ArchiveService } from './ArchiveService.js';
import type { StorageService } from './StorageService.js';

const CHECK_EVERY = 1000;
const RETRY_AFTER = 60_000;

/**
 * Deletes the photos and ZIPs of deleted shoots. A shoot can hold thousands of
 * files, so this runs beside the event consumer, and continues after a restart
 * or a disk error until nothing is left.
 */
export class ShootCleanup {
  constructor(
    private readonly files: Model<FileDocument>,
    private readonly storage: StorageService,
    private readonly archives: ArchiveService
  ) {}

  start(): () => Promise<void> {
    const controller = new AbortController();
    const worker = this.run(controller.signal);
    return async () => {
      controller.abort();
      await worker;
    };
  }

  private async run(signal: AbortSignal): Promise<void> {
    while (!signal.aborted) {
      let pause = CHECK_EVERY;
      try {
        const shootId = await findShootToClean();
        if (shootId !== undefined) {
          await this.clean(shootId, signal);
        }
      } catch (error) {
        // eslint-disable-next-line no-console
        console.error('Could not delete all files of a deleted shoot, will try again', error);
        pause = RETRY_AFTER;
      }
      await delay(pause, undefined, { signal }).catch(() => undefined);
    }
  }

  private async clean(shootId: string, signal: AbortSignal): Promise<void> {
    await removeGuestsOf(shootId);
    for await (const file of this.files.find({ shootId }).cursor()) {
      if (signal.aborted) {return;}
      // The record goes last: without it, a file left on the disk is never found again
      await fs.rm(this.storage.resolvePath(file.storagePath), { force: true });
      await this.storage.deleteVariants(file._id);
      await this.files.deleteOne({ _id: file._id });
    }
    for (const archive of await this.archives.getArchivesByShootId(shootId)) {
      await this.archives.deleteArchive(archive.id);
    }
    await markCleaned(shootId);
  }
}
