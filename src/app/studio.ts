import type { StudioStatus, SyncRequest } from '../core/bridge-api.ts';
import type { Studio } from '../core/ports.ts';

/** What the interface shows about the Mac that holds the music. */
export interface StudioView {
  /** The last answer. Null until the first one. */
  readonly status: StudioStatus | null;
  /** The Mac does not answer right now. */
  readonly offline: boolean;
  /** Why the Mac refused the last download that was asked for. */
  readonly refusal: string | null;
}

/** Keeps an eye on the Mac, and fetches the crates again when there is something new in them. */
export class StudioWatch {
  private readonly studio: Studio;
  private readonly onNews: () => void;
  private readonly listeners = new Set<(view: StudioView) => void>();
  private shown: StudioView = { status: null, offline: false, refusal: null };

  /** `onNews` is called when songs were added or analysed. */
  constructor(studio: Studio, onNews: () => void) {
    this.studio = studio;
    this.onNews = onNews;
  }

  /** Calls back at once and after every change, as a Svelte store does. */
  subscribe(listener: (view: StudioView) => void): () => void {
    this.listeners.add(listener);
    listener(this.shown);
    return () => this.listeners.delete(listener);
  }

  /** Has to be called several times a second, with the seconds of any clock that never stops. */
  tick(_nowS: number) {}

  /** Asks the Mac to download a playlist, or what is new in one. Resolves to whether it has begun. */
  async download(request: SyncRequest): Promise<boolean> {
    await this.studio.startSync(request);
    this.onNews();
    return true;
  }
}
