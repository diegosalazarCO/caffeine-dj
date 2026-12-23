import { createHash } from 'node:crypto';
import path from 'node:path';
import type { Crate } from '../src/core/bridge-api.ts';
import { profileOf } from '../src/core/track.ts';
import { coverOf, listCrateFiles, listCrates, readName } from './audio-files.ts';
import { cacheKey, type CachedTrack, type MeasurementCache } from './cache.ts';
import { isMix } from './playlist-url.ts';
import { cleanSongName, type SongName } from './song-name.ts';

/** Tells the site which crates "get new songs" always finds others for. */
type ListedCrate = Crate & { isMix?: true };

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
  /** Cleaning 5,000 names takes as long as everything else in the list. */
  #names = new WeakMap<CachedTrack, SongName>();

  constructor(root: string, cache: MeasurementCache) {
    this.root = root;
    this.#cache = cache;
  }

  async crates(): Promise<ListedCrate[]> {
    await this.#cache.refresh();
    const places = new Map<string, Place>();
    const names = (await listCrates(this.root)).sort((a, b) => a.localeCompare(b));
    const crates = await Promise.all(
      names.map(async (crate) => {
        const { tracks, covers, playlistUrl } = await listCrateFiles(this.root, crate);
        return {
          name: crate,
          ...(playlistUrl && { playlistUrl }),
          ...(playlistUrl && isMix(playlistUrl) && { isMix: true as const }),
          tracks: tracks.map((file) => {
            const key = cacheKey(crate, file);
            const id = trackId(key);
            places.set(id, { crate, file });
            const cached = this.#cache.get(key);
            const { title, id: songId } = readName(file);
            return {
              id,
              ...(songId && { songId }),
              ...(cached ? this.#nameOf(cached, title) : cleanSongName({ title })),
              hasCover: covers.has(coverOf(file)),
              profile: cached ? profileOf(cached.analysis) : null,
            };
          }),
        };
      }),
    );
    this.#places = places;
    return crates;
  }

  #nameOf(cached: CachedTrack, fallback: string): SongName {
    const name = this.#names.get(cached) ?? cleanSongName({ title: fallback, ...cached });
    this.#names.set(cached, name);
    return name;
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
