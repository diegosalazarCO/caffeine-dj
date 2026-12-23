import {
  initialState,
  padHomeS,
  step,
  type Command,
  type ConductorState,
  type Happening,
} from '../core/conductor.ts';
import type { DeckId } from '../core/deck.ts';
import { PHRASE_BARS, wholeBars } from '../core/grid.ts';
import {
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
import { describeSession, type SessionView } from './view.ts';

export interface SessionPorts {
  readonly mixer: Mixer;
  readonly source: TrackSource;
  readonly analyser: TrackAnalyser;
}

const DECKS: readonly DeckId[] = ['A', 'B'];
/** How often an unreachable library is tried again. */
const RETRY_S = 5;

/**
 * Runs a set: tells the conductor what happens and carries out what it decides through the ports.
 * Whoever owns the session calls `tick` several times a second.
 */
export class Session {
  private readonly ports: SessionPorts;
  private readonly queue = new Queue();
  private readonly listeners = new Set<(view: SessionView) => void>();
  /** Results for tracks that came without one. */
  private readonly analyses = new Map<string, TrackAnalysis>();
  private readonly problems = new Map<string, string>();
  /** What each deck holds, and which load put it there. */
  private readonly decks = new Map<DeckId, { readonly track: Track; readonly load: number }>();
  private state: ConductorState;
  private crates: readonly Crate[] = [];
  private crateId: string | null = null;
  private paused = false;
  private offline = false;
  private retryAtS = Infinity;
  /** Counts loads. The result of any but the latest is no longer wanted. */
  private load = 0;
  /** The next track, as long as it can still be replaced. */
  private upcoming: Turn | null = null;
  /** Decks are filled and freed strictly in turn, so there are never three tracks in memory. */
  private deckWork: Promise<unknown> = Promise.resolve();

  /** The demo passes `maxSoloBars`, so that a visitor hears a mix after about a minute. */
  constructor(ports: SessionPorts, { maxSoloBars = Infinity } = {}) {
    this.ports = ports;
    this.state = initialState(maxSoloBars);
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
        upcoming: this.upcoming?.track ?? null,
        trackOn: (deck) => this.decks.get(deck)?.track,
        crates: this.crates,
        crateId: this.crateId,
        tracks: this.queue.tracks,
        inMixOrder: this.queue.inMixOrder,
        problems: this.problems,
      },
      this.ports.mixer.nowS(),
    );
  }

  /** Lists the crates and opens the first one with something in it. */
  async refresh() {
    try {
      this.crates = await this.ports.source.crates();
      this.offline = false;
    } catch (error) {
      if (!(error instanceof SourceUnreachable)) throw error;
      this.offline = true;
    }
    const first = this.crates.find(({ tracks }) => tracks.length) ?? this.crates[0];
    if (first && this.crateId === null) this.openCrate(first.id);
    else this.notify();
  }

  openCrate(id: string) {
    const crate = this.crates.find((other) => other.id === id);
    if (!crate) return;
    this.crateId = id;
    this.changeQueue(() => this.queue.open(crate, this.liveTrack()));
  }

  setMixOrder(on: boolean) {
    this.changeQueue(() => this.queue.setMixOrder(on, this.liveTrack()));
  }

  /** Plays a track after the live one, or after others that were tapped before it. */
  queueNext(track: Track) {
    if (this.upcoming?.track.id === track.id) return;
    this.changeQueue(() => this.queue.tap(track));
  }

  /** Has to be called inside the listener's tap, which is what unlocks the sound. */
  start() {
    if (this.state.phase !== 'IDLE' || !this.queue.tracks.length) return;
    void this.ports.mixer.resume();
    this.send({ type: 'start' });
  }

  async setPaused(paused: boolean) {
    this.paused = paused;
    this.notify();
    await (paused ? this.ports.mixer.pause() : this.ports.mixer.resume());
  }

  tick() {
    if (this.ports.mixer.nowS() >= this.retryAtS) void this.loadNext();
    this.send({ type: 'tick' });
  }

  mixNext() {
    this.send({ type: 'mixNext' });
  }

  setPreset(preset: Preset) {
    this.send({ type: 'setPreset', preset });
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
    this.upcoming = null;
    if (turn && result instanceof SourceUnreachable) {
      this.offline = true;
      this.queue.putBack(turn);
      this.retryAtS = this.ports.mixer.nowS() + RETRY_S;
      return this.notify();
    }
    if (turn) {
      this.problems.set(turn.track.id, result.message);
      this.queue.markFailed(turn.track);
    }
    // With nothing left, asking again in the middle of a set would never end.
    if (turn || this.state.phase === 'ANALYZING') this.send({ type: 'loadFailed' });
  }

  /** Download, decode, analyse. Returns the reason when it does not work. */
  private async fetch(track: Track, load: number): Promise<LoadedTrack | Error> {
    try {
      const file = await this.ports.source.read(track.id);
      this.offline = false;
      const known = track.analysis ?? this.analyses.get(track.id);
      const { deck, mono } = await this.fillDeck(track, load, file, !known);
      const analysis = known ?? (mono && (await this.ports.analyser.analyse(mono)));
      if (!analysis) throw new Error('This file could not be analysed');
      this.analyses.set(track.id, analysis);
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
