import type { StudioStatus, SyncRequest } from '../core/bridge-api.ts';
import { isSame } from '../core/lib/same.ts';
import { SourceUnreachable, type Studio } from '../core/ports.ts';
import type { SessionOptions } from './session.ts';
import { WRONG_SONGS } from './view.ts';

/** The owner's own music: every song plays to its end. */
export const STUDIO_OPTIONS: SessionOptions = {
  maxSoloBars: Infinity,
  leaving: 'end',
  nothingPlays: WRONG_SONGS,
};

/** How often the Mac is asked how it is doing: while it works on the songs, and otherwise. */
const BUSY_S = 2;
const QUIET_S = 15;
/** Listing a big library takes a while, so it has to be worth it. */
const NEWS_S = 5;
/** `maySync` is only true on the Mac itself, so whoever asks for a download sits in front of it. */
const NO_ANSWER = 'The studio does not answer. Is its Terminal window still open?';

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
  private nowS = 0;
  private asking = false;
  private askAtS = -Infinity;
  /** Questions in a row without an answer. */
  private misses = 0;
  private hasNews = false;
  private nextNewsAtS = -Infinity;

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
  tick(nowS: number) {
    this.nowS = nowS;
    if (!this.asking && nowS >= this.askAtS) void this.ask();
    if (!this.hasNews || nowS < this.nextNewsAtS) return;
    this.hasNews = false;
    this.nextNewsAtS = nowS + NEWS_S;
    this.onNews();
  }

  /** Asks the Mac to download a playlist, or what is new in one. Resolves to whether it has begun. */
  async download(request: SyncRequest): Promise<boolean> {
    this.show({ refusal: null });
    try {
      await this.studio.startSync(request);
    } catch (error) {
      const refusal = error instanceof SourceUnreachable ? NO_ANSWER : (error as Error).message;
      this.show({ refusal });
      return false;
    }
    this.askAtS = -Infinity;
    this.tick(this.nowS);
    return true;
  }

  private async ask() {
    this.asking = true;
    this.askAtS = Infinity;
    const pauseS = await this.studio.status().then(
      (status) => this.hear(status),
      () => this.miss(),
    );
    this.asking = false;
    // A download that began in the meantime wants an answer at once.
    this.askAtS = Math.min(this.askAtS, this.nowS + pauseS);
  }

  /** Returns how long the Mac is left in peace, and so does `miss`. */
  private hear(status: StudioStatus): number {
    const { status: before, offline } = this.shown;
    // The crates were listed when the page opened, so the first answer is no news.
    if (offline || (before && !isSame(tracesOf(before), tracesOf(status)))) this.hasNews = true;
    this.misses = 0;
    this.show({ status, offline: false });
    return isSyncing(status) || status.measuring ? BUSY_S : QUIET_S;
  }

  private miss(): number {
    this.misses++;
    this.show({ offline: true });
    return Math.min(QUIET_S, BUSY_S * 2 ** (this.misses - 1));
  }

  private show(change: Partial<StudioView>) {
    const view = { ...this.shown, ...change };
    if (isSame(view, this.shown)) return;
    this.shown = view;
    for (const listener of this.listeners) listener(view);
  }
}

const isSyncing = ({ sync }: StudioStatus) => sync?.state === 'running';

/** What cannot stay the same when songs are added or analysed. */
function tracesOf(status: StudioStatus) {
  const { sync, measuring, usedBytes } = status;
  return {
    crate: sync?.crate,
    state: sync?.state,
    added: sync?.done,
    analysed: measuring?.done,
    // The only trace of a download from the Terminal. Here it would tell of every half file.
    usedBytes: isSyncing(status) ? null : usedBytes,
  };
}
