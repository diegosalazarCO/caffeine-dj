import { createHash } from 'node:crypto';
import path from 'node:path';
import type { Crate, LibraryTrack } from '../src/core/bridge-api.ts';
import { coverOf, listCrateFiles, listCrates } from './audio-files.ts';
import { cacheKey, readCache, type CachedTrack } from './cache.ts';

interface TrackFiles {
  audio: string;
  cover: string;
}

const trackId = (key: string) => createHash('sha256').update(key).digest('base64url').slice(0, 16);

/** The crates as the site sees them: tracks have opaque ids, and paths never leave the Mac. */
export class Library {
  readonly root: string;
  #files = new Map<string, TrackFiles>();

  constructor(root: string) {
    this.root = root;
  }

  async crates(): Promise<Crate[]> {
    const cache = await readCache(this.root);
    const files = new Map<string, TrackFiles>();
    const names = (await listCrates(this.root)).sort((a, b) => a.localeCompare(b));
    const crates = await Promise.all(
      names.map(async (name) => {
        const { tracks, covers } = await listCrateFiles(this.root, name);
        return {
          name,
          tracks: tracks.map((file) => {
            const key = cacheKey(name, file);
            const id = trackId(key);
            const cover = coverOf(file);
            const dir = path.join(this.root, name);
            files.set(id, { audio: path.join(dir, file), cover: path.join(dir, cover) });
            return describeTrack(id, file, covers.has(cover), cache.get(key));
          }),
        };
      }),
    );
    this.#files = files;
    return crates;
  }

  /** The files behind an id, or null. Looks at the disk again when the id is new. */
  async find(id: string): Promise<TrackFiles | null> {
    if (!this.#files.has(id)) await this.crates();
    return this.#files.get(id) ?? null;
  }
}

function describeTrack(
  id: string,
  file: string,
  hasCover: boolean,
  cached: CachedTrack | undefined,
): LibraryTrack {
  const named = path.parse(file).name.replace(/ \[[^\]]+\]$/, '');
  return {
    id,
    title: cached?.title ?? named,
    ...(cached?.artist && { artist: cached.artist }),
    hasCover,
    analysis: cached
      ? {
          durationS: cached.durationS,
          integratedLufs: cached.integratedLufs,
          samplePeakDb: cached.samplePeakDb,
          beat: cached.beat,
        }
      : null,
  };
}
