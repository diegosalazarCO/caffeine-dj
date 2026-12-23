import type { Crate, Track, TrackFile, TrackSource } from '../core/ports.ts';
import type { TrackAnalysis } from '../core/track.ts';
import { download, downloadJson } from './download.ts';

/** `public/demo-manifest.json`. */
interface DemoManifest {
  readonly tracks: readonly DemoTrack[];
}

interface DemoTrack {
  readonly id: string;
  /** Relative to the manifest. */
  readonly file: string;
  readonly title: string;
  readonly artist: string;
  readonly license: string;
  readonly licenseUrl: string;
  readonly sourceUrl: string;
  readonly analysis: TrackAnalysis;
}

/** The songs that come with the public site. */
export class DemoSource implements TrackSource {
  private readonly manifestUrl: string;
  private readonly songs = new Map<string, DemoTrack>();
  /** The first song, on its way before anybody asks for it. */
  private early: { readonly id: string; readonly file: Promise<TrackFile> } | null = null;

  constructor(manifestUrl: string) {
    this.manifestUrl = manifestUrl;
  }

  /** Also starts to download the first song, so that it can play at once when it is wanted. */
  async crates(): Promise<readonly Crate[]> {
    const { tracks } = await downloadJson<DemoManifest>(this.manifestUrl);
    for (const song of tracks) this.songs.set(song.id, song);
    const [first] = tracks;
    if (first && !this.early) {
      this.early = { id: first.id, file: this.fetchFile(first.id) };
      // If it fails, `read` says so to whoever asked for the song, or tries again.
      this.early.file.catch(() => (this.early = null));
    }
    return [{ id: 'demo', name: 'Songs', keepOrder: true, tracks: tracks.map(toTrack) }];
  }

  read(trackId: string): Promise<TrackFile> {
    const { early } = this;
    if (early?.id !== trackId) return this.fetchFile(trackId);
    // Decoding empties the buffer, so it can be handed out only once.
    this.early = null;
    return early.file;
  }

  private async fetchFile(trackId: string): Promise<TrackFile> {
    const song = this.songs.get(trackId);
    if (!song) throw new Error('This song is not in the demo');
    const url = new URL(song.file, this.manifestUrl).href;
    const audio = await download(url, (response) => response.arrayBuffer());
    return { audio, analysis: song.analysis };
  }
}

function toTrack({ id, title, artist, analysis, ...credit }: DemoTrack): Track {
  const { license, licenseUrl, sourceUrl } = credit;
  return { id, title, artist, profile: analysis, credit: { license, licenseUrl, sourceUrl } };
}
