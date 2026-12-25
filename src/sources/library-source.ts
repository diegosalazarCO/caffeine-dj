import type {
  Crate as BridgeCrate,
  LibraryTrack,
  OpenBroadcast,
  StudioStatus,
  SyncRequest,
} from '../core/bridge-api.ts';
import type { Antenna, Crate, Studio, Track, TrackFile, TrackSource } from '../core/ports.ts';
import type { TrackAnalysis } from '../core/track.ts';
import { isRemix } from '../core/wish.ts';
import { download, downloadJson } from './download.ts';

/** The interface has to say soon that the Mac is asleep. */
const STATUS_SILENCE_MS = 10_000;
/** A track nobody has analysed yet is analysed on the spot, and nothing arrives while that lasts. */
const ANALYSIS_SILENCE_MS = 60_000;

/** The playlists on the owner's Mac, which also serves this page. */
export class LibrarySource implements TrackSource, Studio, Antenna {
  private readonly apiUrl: string;
  /** Hangs up on the song that is being read. */
  private reading = new AbortController();

  constructor(siteUrl: string) {
    this.apiUrl = new URL('api/', siteUrl).href;
  }

  async crates(): Promise<readonly Crate[]> {
    // The browser asks whether its copy is still good, which saves the download but never shows old songs.
    const crates = await downloadJson<BridgeCrate[]>(`${this.apiUrl}crates`, { cache: 'no-cache' });
    return crates.map(({ name, playlistUrl, isMix, tracks }) => ({
      id: name,
      name,
      // The parts of a remix tell one story, and the Mac lists them by the names of their files.
      keepOrder: isRemix({ name }),
      ...(playlistUrl && { playlistUrl }),
      ...(isMix && { isMix }),
      tracks: tracks.map((track) => this.toTrack(track)),
    }));
  }

  async read(trackId: string): Promise<TrackFile> {
    const url = this.trackUrl(trackId);
    // On a slow line the one before would hold up this one.
    this.reading.abort();
    this.reading = new AbortController();
    const { signal } = this.reading;
    const [audio, analysis] = await Promise.all([
      download(url, (response) => response.arrayBuffer(), { signal }),
      downloadJson<TrackAnalysis>(`${url}/analysis`, { signal, silenceMs: ANALYSIS_SILENCE_MS }),
    ]);
    return { audio, analysis };
  }

  status(): Promise<StudioStatus> {
    return downloadJson(`${this.apiUrl}status.json`, { silenceMs: STATUS_SILENCE_MS });
  }

  async startSync(request: SyncRequest): Promise<void> {
    await download(`${this.apiUrl}sync`, (response) => response.text(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
  }

  open(): Promise<OpenBroadcast> {
    return downloadJson(`${this.apiUrl}broadcast`, {
      ...{ method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } },
      silenceMs: STATUS_SILENCE_MS,
    });
  }

  async send(code: string, number: number, piece: ArrayBuffer): Promise<void> {
    await download(`${this.apiUrl}broadcast/${code}/${number}`, (response) => response.text(), {
      ...{ method: 'POST', body: piece, headers: { 'Content-Type': 'application/octet-stream' } },
      // The goodbye still has to arrive when the page is being closed.
      keepalive: piece.byteLength === 0,
      silenceMs: STATUS_SILENCE_MS,
    });
  }

  private toTrack({ id, songId, title, artist, hasCover, profile }: LibraryTrack): Track {
    return {
      id,
      ...(songId && { songId }),
      title,
      ...(artist && { artist }),
      ...(profile && { profile }),
      ...(hasCover && { coverUrl: `${this.trackUrl(id)}/cover` }),
    };
  }

  private trackUrl(id: string): string {
    return `${this.apiUrl}tracks/${encodeURIComponent(id)}`;
  }
}
