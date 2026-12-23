// Finds the beat, key and loudness of the owner's songs: a few at a time, and none of them twice.
import { availableParallelism } from 'node:os';
import path from 'node:path';
import type { StudioStatus } from '../src/core/bridge-api.ts';
import type { TrackAnalysis } from '../src/core/track.ts';
import { listCrateFiles, listCrates } from './audio-files.ts';
import { backgroundAnalyser, type Analyse } from './background.ts';
import {
  cacheKey,
  fingerprint,
  isCurrent,
  MeasurementCache,
  type CachedTrack,
  type Fingerprint,
} from './cache.ts';
import { printable } from './problem.ts';

const MOST_WORKERS = 4;
/** For the server, and for whatever else the owner does on the Mac. */
const FREE_CORES = 2;

export const workersFor = (cores: number): number =>
  Math.max(1, Math.min(MOST_WORKERS, cores - FREE_CORES));

export interface Unreadable {
  file: string;
  reason: string;
}

interface Job {
  /** Somebody is waiting to hear this song, so it goes before the rest. */
  wanted: boolean;
  start(): void;
  measured: Promise<CachedTrack>;
}

export class Measurer {
  readonly cache: MeasurementCache;
  readonly #library: string;
  readonly #signal: AbortSignal;
  readonly #analyse: Analyse;
  readonly #workers: number;
  /** Everything that waits or is being measured, by its key in the cache. */
  readonly #jobs = new Map<string, Job>();
  readonly #waiting: Job[] = [];
  #running = 0;
  #done = 0;

  /** `signal` stops everything. What is already measured is kept. */
  constructor(
    library: string,
    signal: AbortSignal,
    analyse: Analyse = backgroundAnalyser(),
    workers = workersFor(availableParallelism()),
  ) {
    this.#library = library;
    this.#signal = signal;
    this.#analyse = analyse;
    this.#workers = workers;
    this.cache = new MeasurementCache(library);
  }

  /** How many of the songs that had to be measured are done, or null when none is left. */
  get progress(): StudioStatus['measuring'] {
    const left = this.#jobs.size;
    return left ? { done: this.#done, total: this.#done + left } : null;
  }

  /** The analysis of a song somebody is about to hear. Rejects when the file cannot be read. */
  async analysisOf(crate: string, file: string): Promise<TrackAnalysis> {
    await this.cache.refresh();
    const known = this.#known(crate, file, await fingerprint(this.#path(crate, file)));
    return (known ?? (await this.#measure(crate, file, true))).analysis;
  }

  /** Puts a new file in line. If that fails, `measureUnknown` tries again. */
  add(crate: string, file: string): void {
    void this.#measure(crate, file, false);
  }

  /**
   * Measures every file the cache does not know, or knows from before the file or the analyser changed.
   * yt-dlp never visits a finished track again, so without this a track whose measuring failed or
   * was interrupted would stay unmeasured for ever. Returns the files that cannot be read, and
   * throws when the cache cannot be read or written, which is not the fault of any file. `onFound` hears
   * how many songs there are to measure.
   */
  async measureUnknown(
    crates?: readonly string[],
    onFound?: (songs: number) => void,
  ): Promise<Unreadable[]> {
    // What cannot be tidied can still be read. That it cannot be written comes out in the end.
    await this.cache.tidy().catch(() => this.cache.refresh());
    const unreadable: Unreadable[] = [];
    const jobs: Promise<unknown>[] = [];
    for (const crate of crates ?? (await listCrates(this.#library)))
      for (const file of (await listCrateFiles(this.#library, crate)).tracks) {
        if (this.#signal.aborted) break;
        const now = await fingerprint(this.#path(crate, file)).catch(() => null);
        if (now && this.#known(crate, file, now)) continue;
        // One bad file must not end the pass.
        jobs.push(
          this.#measure(crate, file, false).catch(({ message }: Error) =>
            unreadable.push({ file, reason: message }),
          ),
        );
      }
    onFound?.(jobs.length);
    await Promise.all(jobs);
    await this.cache.save();
    return this.#signal.aborted ? [] : unreadable;
  }

  /** As of the cache's last `refresh`. */
  #known(crate: string, file: string, now: Fingerprint): CachedTrack | null {
    const cached = this.cache.get(cacheKey(crate, file));
    return cached && isCurrent(cached, now) ? cached : null;
  }

  #path(crate: string, file: string): string {
    return path.join(this.#library, crate, file);
  }

  /** Joins the line, or whoever already waits for the same file. */
  #measure(crate: string, file: string, wanted: boolean): Promise<CachedTrack> {
    const key = cacheKey(crate, file);
    const job = this.#jobs.get(key) ?? this.#enqueue(key, () => this.#run(crate, file));
    job.wanted ||= wanted;
    this.#startNext();
    return job.measured;
  }

  #enqueue(key: string, run: () => Promise<CachedTrack>): Job {
    let start!: () => void;
    const measured = new Promise<void>((resolve) => (start = resolve)).then(run).finally(() => {
      this.#jobs.delete(key);
      this.#running--;
      this.#done = this.#jobs.size ? this.#done + 1 : 0;
      this.#startNext();
    });
    measured.catch(() => {}); // for `add`, where nobody waits
    const job = { wanted: false, start, measured };
    this.#jobs.set(key, job);
    this.#waiting.push(job);
    return job;
  }

  /** A wanted song does not wait for a worker: it may use one of the free cores. */
  #startNext(): void {
    while (this.#waiting.length) {
      const wanted = this.#waiting.findIndex((job) => job.wanted);
      if (this.#running >= this.#workers + (wanted < 0 ? 0 : 1)) return;
      const [next] = this.#waiting.splice(Math.max(0, wanted), 1);
      this.#running++;
      next!.start();
    }
  }

  async #run(crate: string, file: string): Promise<CachedTrack> {
    this.#signal.throwIfAborted();
    // Taken first: a file that changes meanwhile is then measured again.
    const now = await fingerprint(this.#path(crate, file));
    // A sync in the terminal can have measured it while it waited here.
    await this.cache.refresh();
    const known = this.#known(crate, file, now);
    if (known) return known;
    const measured = { ...now, ...(await this.#analyse(this.#path(crate, file), this.#signal)) };
    this.cache.add(cacheKey(crate, file), measured);
    return measured;
  }
}

/** `measureUnknown` for the studio, which says in its window what went wrong and carries on. */
export async function measureAndReport(
  measurer: Measurer,
  crates?: readonly string[],
  onFound?: (songs: number) => void,
): Promise<void> {
  try {
    for (const { file, reason } of await measurer.measureUnknown(crates, onFound)) {
      const last = reason.trim().split('\n').at(-1)!; // the lines above it are ffmpeg's log
      console.error(`Could not measure ${printable(file)}: ${printable(last)}`);
    }
  } catch (error) {
    console.error(`Could not store what was measured: ${(error as Error).message}`);
  }
}
