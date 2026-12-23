import type { SyncRequest, SyncStatus } from '../src/core/bridge-api.ts';
import { summarise } from './account.ts';
import { chooseCrate, findCrate, normalizeCrateName } from './crate.ts';
import { acquireLock, SYNC_LOCK } from './lock.ts';
import { measureAndReport, type Measurer } from './measure.ts';
import { checkPlaylistUrl } from './playlist-url.ts';
import { Problem } from './problem.ts';
import { requireDownloadTools } from './programs.ts';
import { syncPlaylist } from './sync.ts';
import { STOPPED } from './words.ts';
import { listPlaylist } from './yt-dlp.ts';

/** Downloads started from the studio page, one at a time. */
export class StudioSync {
  status: SyncStatus | null = null;
  #library: string;
  #measurer: Measurer;
  #lockPort: number;
  #stopping = new AbortController();
  #running: Promise<void> = Promise.resolve();

  constructor(library: string, measurer: Measurer, lockPort = SYNC_LOCK) {
    this.#library = library;
    this.#measurer = measurer;
    this.#lockPort = lockPort;
  }

  /**
   * Starts a sync, or returns false when one is running. Throws a Problem for a bad request. What goes
   * wrong later, such as a playlist that does not open, is in `status`.
   */
  async start(request: SyncRequest): Promise<boolean> {
    const url = checkPlaylistUrl(request.url);
    const crate = request.crate === undefined ? null : normalizeCrateName(request.crate);
    if (request.crate !== undefined && !crate)
      throw new Problem('That crate name does not work. Use letters and numbers.');
    const release = await acquireLock(this.#lockPort);
    if (!release) return false;
    this.#running = this.#run(url, crate).finally(release);
    return true;
  }

  async stop(): Promise<void> {
    this.#stopping.abort();
    await this.#running;
  }

  async #run(url: string, named: string | null): Promise<void> {
    const signal = this.#stopping.signal;
    const status: SyncStatus = {
      ...{ crate: named, state: 'running', done: 0, total: 0 },
      message: 'Opening the playlist',
    };
    this.status = status;
    try {
      await requireDownloadTools();
      const playlist = await listPlaylist(url, signal);
      const { name: crate } = named
        ? await findCrate(this.#library, named)
        : await chooseCrate(this.#library, url, playlist);
      status.crate = crate;
      const { tracks, stopped } = await syncPlaylist({
        ...{ library: this.#library, url, playlist, crate, measurer: this.#measurer, signal },
        onProgress: ({ done, total, title }) =>
          Object.assign(status, { done, total, message: title }),
      });
      // What an earlier sync left unmeasured. The new tracks are on their way already.
      void measureAndReport(this.#measurer, [crate]);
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
