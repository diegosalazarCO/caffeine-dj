import { createHash } from 'node:crypto';
import path from 'node:path';
import type { Crate, LibraryTrack } from '../src/core/bridge-api.ts';
import { profileOf } from '../src/core/track.ts';
import { coverOf, listCrateFiles, listCrates, readName } from './audio-files.ts';
import { cacheKey, type CachedTrack, type MeasurementCache } from './cache.ts';

interface TrackFiles {
  crate: string;
  file: string;
  /** Where they are. */
  audio: string;
  cover: string;
}

const trackId = (key: string) => createHash('sha256').update(key).digest('base64url').slice(0, 16);

/** The crates as the site sees them: tracks have opaque ids, and paths never leave the Mac. */
export class Library {
  readonly root: string;
  #cache: MeasurementCache;
  #files = new Map<string, TrackFiles>();

  constructor(root: string, cache: MeasurementCache) {
    this.root = root;
    this.#cache = cache;
  }

  async crates(): Promise<Crate[]> {
    await this.#cache.refresh();
    const files = new Map<string, TrackFiles>();
    const names = (await listCrates(this.root)).sort((a, b) => a.localeCompare(b));
    const crates = await Promise.all(
      names.map(async (name) => {
        const { tracks, covers, playlistUrl } = await listCrateFiles(this.root, name);
        return {
          name,
          ...(playlistUrl && { playlistUrl }),
          tracks: tracks.map((file) => {
            const key = cacheKey(name, file);
            const id = trackId(key);
            const cover = coverOf(file);
            const dir = path.join(this.root, name);
            files.set(id, {
              ...{ crate: name, file },
              ...{ audio: path.join(dir, file), cover: path.join(dir, cover) },
            });
            return describeTrack(id, file, covers.has(cover), this.#cache.get(key));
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
  return {
    id,
    title: cached?.title ?? readName(file).title,
    ...(cached?.artist && { artist: cached.artist }),
    hasCover,
    profile: cached ? profileOf(cached.analysis) : null,
  };
}
