import { createHash } from 'node:crypto';
import path from 'node:path';
import type { Crate, LibraryTrack } from '../src/core/bridge-api.ts';
import { profileOf } from '../src/core/track.ts';
import { coverOf, listCrateFiles, listCrates, readName } from './audio-files.ts';
import { cacheKey, type CachedTrack, type MeasurementCache } from './cache.ts';

interface Place {
  crate: string;
  file: string;
}

export interface TrackFiles extends Place {
  /** Where they are. */
  audio: string;
  cover: string;
}

const trackId = (key: string) => createHash('sha256').update(key).digest('base64url').slice(0, 16);

/** The crates as the site sees them: tracks have opaque ids, and paths never leave the Mac. */
export class Library {
  readonly root: string;
  #cache: MeasurementCache;
  #places = new Map<string, Place>();

  constructor(root: string, cache: MeasurementCache) {
    this.root = root;
    this.#cache = cache;
  }

  async crates(): Promise<Crate[]> {
    await this.#cache.refresh();
    const places = new Map<string, Place>();
    const names = (await listCrates(this.root)).sort((a, b) => a.localeCompare(b));
    const crates = await Promise.all(
      names.map(async (crate) => {
        const { tracks, covers, playlistUrl } = await listCrateFiles(this.root, crate);
        return {
          name: crate,
          ...(playlistUrl && { playlistUrl }),
          tracks: tracks.map((file) => {
            const key = cacheKey(crate, file);
            const id = trackId(key);
            places.set(id, { crate, file });
            return describeTrack(id, file, covers.has(coverOf(file)), this.#cache.get(key));
          }),
        };
      }),
    );
    this.#places = places;
    return crates;
  }

  /** The files behind an id, or null. Looks at the disk again when the id is new. */
  async find(id: string): Promise<TrackFiles | null> {
    if (!this.#places.has(id)) await this.crates();
    const place = this.#places.get(id);
    if (!place) return null;
    const audio = path.join(this.root, place.crate, place.file);
    return { ...place, audio, cover: path.join(path.dirname(audio), coverOf(place.file)) };
  }
}

function describeTrack(
  id: string,
  file: string,
  hasCover: boolean,
  cached: CachedTrack | undefined,
): LibraryTrack {
  const { title, id: songId } = readName(file);
  return {
    id,
    ...(songId && { songId }),
    title: cached?.title ?? title,
    ...(cached?.artist && { artist: cached.artist }),
    hasCover,
    profile: cached ? profileOf(cached.analysis) : null,
  };
}
