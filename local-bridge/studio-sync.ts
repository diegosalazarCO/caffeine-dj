import type { SyncRequest, SyncStatus } from '../src/core/bridge-api.ts';
import { summarise } from './account.ts';
import { normalizeCrateName } from './crate.ts';
import { acquireLock, SYNC_LOCK } from './lock.ts';
import { checkPlaylistUrl } from './playlist-url.ts';
import { Problem } from './problem.ts';
import { syncPlaylist } from './sync.ts';
import { STOPPED } from './words.ts';

/** Downloads started from the studio page, one at a time. */
export class StudioSync {
  status: SyncStatus | null = null;
  #library: string;
  #lockPort: number;
  #stopping = new AbortController();
  #running: Promise<void> = Promise.resolve();

  constructor(library: string, lockPort = SYNC_LOCK) {
    this.#library = library;
    this.#lockPort = lockPort;
  }

  /** Starts a sync, or returns false when one is running. Throws a Problem for a bad request. */
  async start(request: SyncRequest): Promise<boolean> {
    const url = checkPlaylistUrl(request.url);
    const crate = normalizeCrateName(request.crate);
    if (!crate) throw new Problem('That crate name does not work. Use letters and numbers.');
    const release = await acquireLock(this.#lockPort);
    if (!release) return false;
    this.#running = this.#run(url, crate).finally(release);
    return true;
  }

  async stop(): Promise<void> {
    this.#stopping.abort();
    await this.#running;
  }

  async #run(url: string, crate: string): Promise<void> {
    const status: SyncStatus = { crate, state: 'running', done: 0, total: 0, message: 'Starting' };
    this.status = status;
    try {
      const { tracks, stopped } = await syncPlaylist({
        ...{ library: this.#library, url, crate, signal: this.#stopping.signal },
        onProgress: ({ done, total, title }) =>
          Object.assign(status, { done, total, message: title }),
      });
      status.state = stopped ? 'failed' : 'finished';
      status.message = `${summarise(tracks)}${stopped ? `. ${STOPPED[stopped].trim()}` : ''}`;
    } catch (error) {
      if (this.#stopping.signal.aborted) return; // the studio is closing
      if (!(error instanceof Problem)) console.error(error);
      status.state = 'failed';
      status.message =
        error instanceof Problem ? error.message : 'Something went wrong on the Mac.';
    }
  }
}
