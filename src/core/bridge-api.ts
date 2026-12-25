// What the site and the Mac bridge say to each other. Both import these types, so they cannot
// drift apart.
import type { TrackProfile } from './profile.ts';

/** `GET api/status.json` on the Mac. On GitHub Pages the same path is a file with `mode: 'demo'`. */
export interface StudioStatus {
  mode: 'studio';
  usedBytes: number;
  limitBytes: number;
  /** The last download started through the bridge, or null when there was none. */
  sync: SyncStatus | null;
  /** How far the search for every track's beat has come, or null when none is left. */
  measuring: { done: number; total: number } | null;
  /** Whether this browser runs on the Mac itself, the only place where a download can be started. */
  maySync: boolean;
}

/** From 36 GB of 40. */
export const isNearlyFull = (room: Pick<StudioStatus, 'usedBytes' | 'limitBytes'>): boolean =>
  room.usedBytes >= 0.9 * room.limitBytes;

export interface SyncStatus {
  /** Null while the playlist is being opened to find out its title. */
  crate: string | null;
  state: 'running' | 'finished' | 'failed';
  done: number;
  total: number;
  /** A sentence to show: the track in progress, or how it ended. */
  message: string;
}

/** `GET api/crates`. */
export interface Crate {
  name: string;
  /** Missing for a folder that no download has filled. */
  playlistUrl?: string;
  /** YouTube makes a Mix up as it goes, so its address brings other songs every time. */
  isMix?: boolean;
  /** By name. */
  tracks: LibraryTrack[];
}

export interface LibraryTrack {
  /**
   * Opaque. `api/tracks/<id>` is the audio, `api/tracks/<id>/cover` the picture and
   * `api/tracks/<id>/analysis` the complete TrackAnalysis, worked out on the spot if need be.
   */
  id: string;
  /** What its site calls the song, to recognise it in another playlist. */
  songId?: string;
  title: string;
  artist?: string;
  hasCover: boolean;
  /** Null until the Mac has analysed the file. */
  profile: TrackProfile | null;
}

/** Body of `POST api/sync`. */
export interface SyncRequest {
  url: string;
  /** Left out for a new playlist, which then gets a crate named after its title. */
  crate?: string;
}

/**
 * Answer to `POST api/broadcast`. The page then sends its recording to `api/broadcast/<code>/<number>`,
 * piece by piece from 0, as `application/octet-stream`. An empty piece ends it.
 */
export interface OpenBroadcast {
  code: string;
  /** For every device in the same Wi-Fi. */
  link: string;
}

/** Any refusal by the bridge. A bad file has to be a 4xx, because the site asks again after a 5xx. */
export interface BridgeError {
  error: string;
}

/** Checks the shape only. The bridge decides which addresses and names it accepts. */
export function parseSyncRequest(body: unknown): SyncRequest | null {
  if (typeof body !== 'object' || body === null) return null;
  const { url, crate } = body as Record<string, unknown>;
  if (typeof url !== 'string' || !['string', 'undefined'].includes(typeof crate)) return null;
  return { url, ...(typeof crate === 'string' && { crate }) };
}
