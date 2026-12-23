import path from 'node:path';
import { analyseInBackground } from './analysis.ts';
import { listCrateFiles, listCrates } from './audio-files.ts';
import { addToCache, cacheKey, fingerprint, isCurrent, readCache } from './cache.ts';

export async function measureTrack(library: string, crate: string, file: string): Promise<void> {
  const full = path.join(library, crate, file);
  const before = await fingerprint(full);
  const facts = await analyseInBackground(full);
  await addToCache(library, cacheKey(crate, file), { ...before, ...facts });
}

/**
 * The repair pass: measures every file the cache does not know, or knows from before it changed.
 * yt-dlp never visits a finished track again, so without this a track whose measuring failed or
 * was interrupted would stay unmeasured for ever. Returns the files that still cannot be read.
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
      try {
        const now = await fingerprint(path.join(library, crate, file));
        if (isCurrent(cache.get(cacheKey(crate, file)), now)) continue;
        await measureTrack(library, crate, file);
      } catch {
        unreadable.push(file); // one bad file must not end the pass
      }
    }
  }
  return unreadable;
}
