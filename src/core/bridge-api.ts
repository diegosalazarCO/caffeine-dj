// What the site and the Mac bridge say to each other. Both import these types, so they cannot
// drift apart.

/** `GET api/status.json` on the Mac. On GitHub Pages the same path is a file with `mode: 'demo'`. */
export interface StudioStatus {
  mode: 'studio';
  usedBytes: number;
  limitBytes: number;
  /** The last download started through the bridge, or null when there was none. */
  sync: SyncStatus | null;
}

export interface SyncStatus {
  crate: string;
  state: 'running' | 'finished' | 'failed';
  done: number;
  total: number;
  /** A sentence to show: the track in progress, or how it ended. */
  message: string;
}

/** `GET api/crates`. */
export interface Crate {
  name: string;
  tracks: LibraryTrack[];
}

export interface LibraryTrack {
  /** Opaque. `api/tracks/<id>` is the audio and `api/tracks/<id>/cover` the picture. */
  id: string;
  title: string;
  artist?: string;
  hasCover: boolean;
  /** Null until the Mac has measured the file. */
  analysis: MeasuredTrack | null;
}

export interface MeasuredTrack {
  durationS: number;
  integratedLufs: number;
  samplePeakDb: number;
  /** Tempo, bars and key. Null until the core has a beat analyser. */
  beat: null;
}

/** Body of `POST api/sync`. */
export interface SyncRequest {
  url: string;
  crate: string;
}

/** Any refusal by the bridge. */
export interface BridgeError {
  error: string;
}

/** Checks the shape only. The bridge decides which addresses and names it accepts. */
export function parseSyncRequest(body: unknown): SyncRequest | null {
  if (typeof body !== 'object' || body === null) return null;
  const { url, crate } = body as Record<string, unknown>;
  return typeof url === 'string' && typeof crate === 'string' ? { url, crate } : null;
}
