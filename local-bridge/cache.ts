// bpm-cache.json: what was measured in each file, so that no file is measured twice.
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { ANALYSER_VERSION } from '../src/core/analysis.ts';
import type { AnalysedFile } from './analysis.ts';
import { CACHE_LOCK, withLock } from './lock.ts';
import { replaceFile } from './replace-file.ts';

/** Writing the file takes longer the more songs it holds, so results are collected first. */
const SAVE_EVERY_MS = 5_000;

const cachePath = (library: string) => path.join(library, 'bpm-cache.json');

/** How to tell that a file, or the analyser, changed since. */
export interface Fingerprint {
  version: number;
  size: number;
  mtimeMs: number;
}

export type CachedTrack = Fingerprint & AnalysedFile;

/** macOS can hand back an accented name in another form than the one that was typed. */
export const cacheKey = (crate: string, file: string): string =>
  `${crate}/${file}`.normalize('NFC');

export async function readCache(library: string): Promise<Map<string, CachedTrack>> {
  const text = await readFile(cachePath(library), 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return '{}';
    throw error;
  });
  try {
    const entries = Object.entries<CachedTrack>(JSON.parse(text));
    // What another version wrote has another shape, and is out of date anyway.
    return new Map(entries.filter(([, track]) => track?.version === ANALYSER_VERSION));
  } catch {
    return new Map(); // damaged by hand. Everything in it can be measured again
  }
}

export async function fingerprint(file: string): Promise<Fingerprint> {
  const { size, mtimeMs } = await stat(file);
  return { version: ANALYSER_VERSION, size, mtimeMs };
}

export const isCurrent = (cached: Fingerprint | undefined, now: Fingerprint): boolean =>
  cached?.version === now.version && cached.size === now.size && cached.mtimeMs === now.mtimeMs;

/** The cache as one program sees it. A sync and the studio can both be running, each with its own. */
export class MeasurementCache {
  readonly #library: string;
  /** What the file held when it was last read, and how to tell that it has changed since. */
  #stored: ReadonlyMap<string, CachedTrack> = new Map();
  #stamp = '';
  /** What this program measured. Kept, so that nothing is missing while the file is written. */
  readonly #ours = new Map<string, CachedTrack>();
  readonly #unsaved = new Map<string, CachedTrack>();
  #saving: Promise<void> = Promise.resolve();
  #timer: NodeJS.Timeout | undefined;

  constructor(library: string) {
    this.#library = library;
  }

  /** As of the last `refresh`. */
  get(key: string): CachedTrack | undefined {
    return this.#ours.get(key) ?? this.#stored.get(key);
  }

  /** What is known about a file with this fingerprint. */
  async find(key: string, now: Fingerprint): Promise<CachedTrack | null> {
    await this.refresh();
    const cached = this.get(key);
    return cached && isCurrent(cached, now) ? cached : null;
  }

  /** Reads the file again if another program has written it. */
  async refresh(): Promise<void> {
    const stamp = await this.#readStamp();
    if (stamp === this.#stamp) return;
    this.#stored = await readCache(this.#library);
    this.#stamp = stamp;
  }

  /** Known to this program at once, and to others soon. Call `save` before the program ends. */
  add(key: string, track: CachedTrack): void {
    this.#ours.set(key, track);
    this.#unsaved.set(key, track);
    // When this fails the results stay unsaved, and the last `save` says why.
    this.#timer ??= setTimeout(() => void this.save().catch(() => {}), SAVE_EVERY_MS).unref();
  }

  /** Writes what is new since the last time. Throws when the file cannot be written. */
  save(): Promise<void> {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    const saved = this.#saving.then(() => this.#write());
    this.#saving = saved.catch(() => {});
    return saved;
  }

  async #write(): Promise<void> {
    if (!this.#unsaved.size) return;
    // Another program can have written since, so read, merge and replace as one.
    await withLock(CACHE_LOCK, async () => {
      await this.refresh();
      const news = new Map(this.#unsaved);
      const merged = new Map([...this.#stored, ...news]);
      await replaceFile(cachePath(this.#library), JSON.stringify(Object.fromEntries(merged)));
      this.#stored = merged;
      this.#stamp = await this.#readStamp();
      for (const [key, track] of news)
        if (this.#unsaved.get(key) === track) this.#unsaved.delete(key);
    });
  }

  async #readStamp(): Promise<string> {
    const found = await stat(cachePath(this.#library)).catch(() => null);
    return found ? `${found.ino} ${found.size} ${found.mtimeMs}` : 'none';
  }
}
