import {
  initialState,
  padHomeS,
  step,
  type Command,
  type ConductorState,
  type Happening,
  type SetOptions,
} from '../core/conductor.ts';
import type { DeckId, Leaving } from '../core/deck.ts';
import { PHRASE_BARS, wholeBars } from '../core/grid.ts';
import { isSame } from '../core/lib/same.ts';
import {
  SoundNotStarted,
  SourceUnreachable,
  type Crate,
  type Mixer,
  type Track,
  type TrackAnalyser,
  type TrackSource,
} from '../core/ports.ts';
import type { TrackAnalysis } from '../core/track.ts';
import type { LoadedTrack, Preset } from '../core/transition.ts';
import { Queue, type Turn } from './queue.ts';
import { describeSession, WRONG_BROWSER, type SessionView } from './view.ts';

export interface SessionPorts {
  readonly mixer: Mixer;
  readonly source: TrackSource;
  readonly analyser: TrackAnalyser;
}

export interface SessionOptions extends SetOptions {
  /** Whether the DJ puts every crate in order. Left out, each crate decides. */
  readonly mixOrder?: boolean | undefined;
  /** What to say when no song will play. */
  readonly nothingPlays?: string;
}

/** What the listener chose, in the form in which the next session takes it. */
export type Choices = Pick<SessionOptions, 'mixOrder' | 'leaving' | 'preset'>;

const DECKS: readonly DeckId[] = ['A', 'B'];
/** How often an unreachable library is tried again. */
const RETRY_S = 5;

/**
 * Runs a set: tells the conductor what happens and carries out what it decides through the ports.
 * Whoever owns the session calls `tick` several times a second.
 */
export class Session {
  private readonly ports: SessionPorts;
  private readonly nothingPlays: string;
  private readonly queue = new Queue();
  private readonly listeners = new Set<(view: SessionView) => void>();
  /** For tracks that came without a profile. */
  private readonly analyses = new Map<string, TrackAnalysis>();
  private readonly problems = new Map<string, string>();
  /** What each deck holds, and which load put it there. */
  private readonly decks = new Map<DeckId, { readonly track: Track; readonly load: number }>();
  private state: ConductorState;
  private crates: readonly Crate[] = [];
  /** The crate on the screen. */
  private crateId: string | null = null;
  /** The crate in the queue. Another one than on the screen while that is still empty. */
  private queuedId: string | null = null;
  /** The listener's choice for every crate. */
  private mixOrder: boolean | undefined;
  private paused = false;
  private offline = false;
  private retryAtS = Infinity;
  private relistAtS = Infinity;
  /** The latest listing that has begun, and the one that waits for it. */
  private listing: Promise<unknown> = Promise.resolve();
  private nextListing: Promise<void> | null = null;
  /** Counts loads. The result of any but the latest is no longer wanted. */
  private load = 0;
  /** The next track, as long as it can still be replaced. */
  private upcoming: Turn | null = null;
  /** Decks are filled and freed strictly in turn, so there are never three tracks in memory. */
  private deckWork: Promise<unknown> = Promise.resolve();

  constructor(
    ports: SessionPorts,
    { mixOrder, nothingPlays = WRONG_BROWSER, ...options }: SessionOptions = {},
  ) {
    this.ports = ports;
    this.mixOrder = mixOrder;
    this.nothingPlays = nothingPlays;
    this.state = initialState(options);
  }

  get choices(): Choices {
    return {
      mixOrder: this.mixOrder,
      leaving: this.state.leaving,
      preset: this.state.preset,
    };
  }

  /** Calls back at once and after every change, as a Svelte store does. */
  subscribe(listener: (view: SessionView) => void): () => void {
    this.listeners.add(listener);
    listener(this.view());
    return () => this.listeners.delete(listener);
  }

  view(): SessionView {
    return describeSession(
      this.state,
      {
        paused: this.paused,
        offline: this.offline,
        nothingPlays: this.nothingPlays,
        upcoming: this.upcoming?.track ?? null,
        trackOn: (deck) => this.decks.get(deck)?.track,
        crates: this.crates,
        crateId: this.crateId,
        tracks: this.crateId === this.queuedId ? this.queue.tracks : [],
        inMixOrder: this.queue.inMixOrder,
        problems: this.problems,
      },
      this.ports.mixer.nowS(),
    );
  }

  /**
   * Lists the crates. Opens the first one with something in it, or takes over what is new in the open one.
   * One listing at a time: on a slow line they would pile up, and an old answer could arrive last.
   */
  refresh(): Promise<void> {
    this.nextListing ??= this.listing.then(() => {
      this.nextListing = null;
      const listing = this.list();
      this.listing = listing.catch(() => {});
      return listing;
    });
    return this.nextListing;
  }

  /** Without anything in it, a crate waits on the screen while the set goes on with the one before. */
  openCrate(id: string) {
    const crate = this.crates.find((other) => other.id === id);
    if (!crate) return;
    this.crateId = id;
    if (!crate.tracks.length) return this.notify();
    if (id === this.queuedId) return this.updateCrate(crate);
    this.queuedId = id;
    const keepOrder = this.mixOrder === undefined ? crate.keepOrder : !this.mixOrder;
    const tracks = this.analysed(crate);
    this.changeQueue(() => this.queue.open({ tracks, keepOrder }, this.liveTrack()));
  }

  /** Holds for every crate from now on. */
  setMixOrder(on: boolean) {
    this.mixOrder = on;
    if (on === this.queue.inMixOrder) return this.notify();
    this.changeQueue(() => this.queue.setMixOrder(on));
  }

  /** Plays a track after the live one, or after others that were tapped before it. */
  queueNext(track: Track) {
    const { upcoming } = this;
    if (upcoming?.track.id !== track.id) return this.changeQueue(() => this.queue.tap(track));
    // It is on its way already. From now on a later tap has to wait for it.
    this.upcoming = { ...upcoming, tapped: true };
  }

  /** Has to be called inside the listener's tap, which is what unlocks the sound. */
  start() {
    if (!this.view().canStart) return;
    void this.ports.mixer.resume();
    this.send({ type: 'start' });
  }

  async setPaused(paused: boolean) {
    this.paused = paused;
    this.notify();
    await (paused ? this.ports.mixer.pause() : this.ports.mixer.resume());
  }

  tick() {
    const nowS = this.ports.mixer.nowS();
    if (nowS >= this.retryAtS) void this.loadNext();
    if (nowS >= this.relistAtS) void this.refresh();
    this.send({ type: 'tick' });
  }

  mixNext() {
    this.send({ type: 'mixNext' });
  }

  setPreset(preset: Preset) {
    this.send({ type: 'setPreset', preset });
  }

  /** What happens to a song that the next one cannot overlap. */
  setLeaving(leaving: Leaving) {
    this.send({ type: 'setLeaving', leaving });
  }

  holdBuild(held: boolean) {
    this.send({ type: held ? 'buildDown' : 'buildUp' });
  }

  movePad(x: number, y: number) {
    this.ports.mixer.movePad(x, y);
  }

  releasePad() {
    const { mixer } = this.ports;
    mixer.releasePad(padHomeS(this.state, mixer.nowS()));
  }

  private send(happening: Happening) {
    const [state, commands] = step(this.state, { ...happening, now: this.ports.mixer.nowS() });
    this.state = state;
    for (const command of commands) this.obey(command);
    this.notify();
  }

  private notify() {
    if (!this.listeners.size) return;
    const view = this.view();
    for (const listener of this.listeners) listener(view);
  }

  private obey(command: Command) {
    switch (command.type) {
      case 'loadNext':
        return void this.loadNext();
      case 'evictNext':
        return this.evictNext();
      case 'release':
        return void this.freeDeck(command.deck).then(() => this.send({ type: 'deckReleased' }));
      case 'stop':
        void this.inTurn(() => this.ports.mixer.fadeOut(command.deck));
        return void this.freeDeck(command.deck);
      case 'play':
      case 'mix':
        this.upcoming = null;
    }
    this.ports.mixer.run(command);
  }

  private async list() {
    this.relistAtS = Infinity;
    let crates: readonly Crate[];
    try {
      crates = await this.ports.source.crates();
    } catch (error) {
      if (!(error instanceof SourceUnreachable)) throw error;
      this.offline = true;
      this.relistAtS = this.ports.mixer.nowS() + RETRY_S;
      return this.notify();
    }
    if (!this.offline && isSame(crates, this.crates)) return;
    this.offline = false;
    this.crates = crates;
    const open = crates.find(({ id }) => id === this.crateId);
    // The listener has opened an empty crate, so songs are on their way to it.
    const isAwaited = open && open.id !== this.queuedId;
    const next =
      isAwaited || open?.tracks.length ? open : crates.find(({ tracks }) => tracks.length);
    if (next) return this.openCrate(next.id);
    this.crateId = null;
    this.queuedId = null;
    this.queue.update([]);
    this.notify();
  }

  /** Changes what comes next, and replaces a track that was loaded from the crate for its place. */
  private changeQueue(change: () => void) {
    const { upcoming } = this;
    const { phase } = this.state;
    // A tapped track stays first in line, and the first track of a set is already on its way.
    const replaces = !upcoming?.tapped && (phase === 'CRUISING' || phase === 'HOLD_LOOP');
    if (replaces && upcoming) this.queue.putBack(upcoming);
    if (replaces) this.upcoming = null;
    change();
    if (replaces) this.send({ type: 'queueChanged' });
    else this.notify();
  }

  private updateCrate(crate: Crate) {
    const update = () => this.queue.update(this.analysed(crate));
    // What is on its way stays. With nothing on its way, one of the new tracks may be what is missing.
    if (!this.upcoming) return this.changeQueue(update);
    update();
    this.notify();
  }

  /** The tracks of a crate with what we found out about them ourselves. */
  private analysed({ tracks }: Crate): Track[] {
    return tracks.map((track) => {
      const profile = track.profile ?? this.analyses.get(track.id);
      return profile ? { ...track, profile } : track;
    });
  }

  private evictNext() {
    const dropped = this.load++;
    this.retryAtS = Infinity;
    if (this.upcoming) this.queue.putBack(this.upcoming);
    this.upcoming = null;
    void this.freeLoad(dropped);
  }

  private async loadNext() {
    const load = ++this.load;
    this.retryAtS = Infinity;
    const turn = this.queue.take();
    this.upcoming = turn;
    const result = turn ? await this.fetch(turn.track, load) : new Error('Nothing left to play');
    if (load !== this.load) return;
    if (!(result instanceof Error)) return this.send({ type: 'loaded', ...result });

    await this.freeLoad(load);
    if (load !== this.load) return;
    // Not `turn`: it may have been tapped while it loaded.
    const { upcoming } = this;
    this.upcoming = null;
    if (upcoming && result instanceof SourceUnreachable) {
      this.offline = true;
      this.queue.putBack(upcoming);
      this.retryAtS = this.ports.mixer.nowS() + RETRY_S;
      return this.notify();
    }
    if (upcoming && result instanceof SoundNotStarted) {
      this.queue.putBack(upcoming);
      return this.send({ type: 'soundFailed' });
    }
    if (upcoming) {
      this.problems.set(upcoming.track.id, result.message);
      this.queue.markFailed(upcoming);
    }
    // With nothing left, asking again in the middle of a set would never end.
    if (upcoming || this.state.phase === 'ANALYZING') this.send({ type: 'loadFailed' });
  }

  /** Download, decode, analyse. Returns the reason when it does not work. */
  private async fetch(track: Track, load: number): Promise<LoadedTrack | Error> {
    try {
      const file = await this.ports.source.read(track.id);
      this.offline = false;
      const known = file.analysis ?? this.analyses.get(track.id);
      const { deck, mono } = await this.fillDeck(track, load, file.audio, !known);
      const analysis = known ?? (mono && (await this.ports.analyser.analyse(mono)));
      if (!analysis) throw new Error('This file could not be analysed');
      if (!track.profile) {
        this.analyses.set(track.id, analysis);
        this.queue.learn(track.id, analysis);
      }
      if (wholeBars(analysis) < PHRASE_BARS) throw new Error('Too short to mix');
      this.problems.delete(track.id);
      return { deck, analysis };
    } catch (error) {
      return error instanceof Error ? error : new Error(String(error));
    }
  }

  private fillDeck(track: Track, load: number, file: ArrayBuffer, wantsMono: boolean) {
    return this.inTurn(async () => {
      if (load !== this.load) throw new Error('No longer wanted');
      const deck = DECKS.find((id) => !this.decks.has(id));
      if (!deck) throw new Error('Both decks are in use');
      this.decks.set(deck, { track, load });
      return { deck, mono: await this.ports.mixer.load(deck, file, wantsMono) };
    });
  }

  /** Frees the deck that a load has filled, if it got that far. */
  private freeLoad(load: number) {
    return this.inTurn(async () => {
      for (const [deck, held] of this.decks) if (held.load === load) await this.empty(deck);
    });
  }

  private freeDeck(deck: DeckId) {
    return this.inTurn(() => this.empty(deck));
  }

  private async empty(deck: DeckId) {
    await this.ports.mixer.unload(deck);
    this.decks.delete(deck);
  }

  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const done = this.deckWork.then(work);
    this.deckWork = done.catch(() => {});
    return done;
  }

  private liveTrack(): Track | undefined {
    return 'live' in this.state ? this.decks.get(this.state.live.id)?.track : undefined;
  }
}
