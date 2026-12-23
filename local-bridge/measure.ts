import path from 'node:path';
import { analyseInBackground } from './analysis.ts';
import { listCrateFiles, listCrates } from './audio-files.ts';
import { addToCache, cacheKey, fingerprint, isCurrent, readCache } from './cache.ts';
import type { CachedTrack } from './cache.ts';

/** Takes the fingerprint first: a file that changes meanwhile is then measured again. */
async function measure(file: string): Promise<CachedTrack> {
  const before = await fingerprint(file);
  return { ...before, ...(await analyseInBackground(file)) };
}

export async function measureTrack(library: string, crate: string, file: string): Promise<void> {
  const measured = await measure(path.join(library, crate, file));
  await addToCache(library, cacheKey(crate, file), measured);
}

/**
 * The repair pass: measures every file the cache does not know, or knows from before it changed.
 * yt-dlp never visits a finished track again, so without this a track whose measuring failed or
 * was interrupted would stay unmeasured for ever. Returns the files that still cannot be read, and
 * throws when the cache cannot be written, which is not the fault of any file.
 */
export async function measureUnknown(
  library: string,
  signal: AbortSignal,
  crates?: readonly string[],
): Promise<string[]> {
  const unreadable: string[] = [];
  const cache = await readCache(library);
  for (const crate of crates ?? (await listCrates(library))) {
    const { tracks } = await listCrateFiles(library, crate);
    for (const file of tracks) {
      if (signal.aborted) return unreadable;
      const full = path.join(library, crate, file);
      const key = cacheKey(crate, file);
      let measured: CachedTrack;
      try {
        if (isCurrent(cache.get(key), await fingerprint(full))) continue;
        measured = await measure(full);
      } catch {
        unreadable.push(file); // one bad file must not end the pass
        continue;
      }
      await addToCache(library, key, measured);
    }
  }
  return unreadable;
}
