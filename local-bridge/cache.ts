// bpm-cache.json: what was measured in each file, so that no file is measured twice.
import { readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ANALYSER_VERSION } from '../src/core/analysis.ts';
import type { AnalysedFile } from './analysis.ts';
import { CACHE_LOCK, withLock } from './lock.ts';

const cachePath = (library: string) => path.join(library, 'bpm-cache.json');

/** How to tell that a file, or the analyser, changed since. */
interface Fingerprint {
  version: number;
  size: number;
  mtimeMs: number;
}

export type CachedTrack = Fingerprint & AnalysedFile;
export type Cache = ReadonlyMap<string, CachedTrack>;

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

export const isCurrent = (cached: CachedTrack | undefined, now: Fingerprint): boolean =>
  cached?.version === now.version && cached.size === now.size && cached.mtimeMs === now.mtimeMs;

/** Adds one track. A sync and the studio can both be running, so read, merge and replace as one. */
export async function addToCache(library: string, key: string, track: CachedTrack): Promise<void> {
  await withLock(CACHE_LOCK, async () => {
    const cache = await readCache(library);
    cache.set(key, track);
    const temporary = `${cachePath(library)}.tmp`;
    await writeFile(temporary, JSON.stringify(Object.fromEntries(cache)));
    await rename(temporary, cachePath(library));
  });
}
