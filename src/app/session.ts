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
import { profileOf } from '../core/profile.ts';
import type { TrackAnalysis } from '../core/track.ts';
import type { LoadedTrack, Preset } from '../core/transition.ts';
import type { Wish } from '../core/wish.ts';
import { Library } from './library.ts';
import { Queue, type Turn } from './queue.ts';
import { searchSongs } from './search.ts';
import { describeSession, WRONG_BROWSER, type SessionView } from './view.ts';

export interface SessionPorts {
  readonly mixer: Mixer;
  readonly source: TrackSource;
  readonly analyser: TrackAnalyser;
}

export interface SessionOptions extends SetOptions {
  readonly wish?: Wish;
  /** For the choice of songs, as Math.random. Without it, the same library always gives the same set. */
  readonly random?: () => number;
  /** What to say when no song will play. */
  readonly nothingPlays?: string;
  /** A song that does not fit a new mood makes way as soon as one that does is ready, instead of playing on. */
  readonly turnsAtOnce?: boolean;
}

/** What is heard of one song at this moment. */
export interface Heard {
  /** Of this song on this deck. A song can follow itself, and is then heard on both. */
  readonly id: string;
  /** In each band of `src/core/dsp/bands.ts`. Null before there is sound. The next look may use the same array. */
  readonly powers: ArrayLike<number> | null;
}

/** For what moves with the sound. */
export interface Sounding {
  readonly live: Heard | null;
  /** Only while it is mixed in. */
  readonly next: Heard | null;
  /** So much later than now it leaves the speakers or the headphones. */
  readonly lagS: number;
}

/** What the listener chose, in the form in which the next session takes it. */
export type Choices = Pick<SessionOptions, 'wish' | 'leaving' | 'preset'>;

const DECKS: readonly DeckId[] = ['A', 'B'];
/** A list that somebody can still read. */
const MOST_LISTED = 50;
/** How often an unreachable library is tried again. */
const RETRY_S = 5;
/** When the library has answered this often between the tries for a song, the next miss is the song's fault. */
const ENOUGH_ANSWERS = 2;

/**
 * Runs a set: tells the conductor what happens and carries out what it decides through the ports.
 * Whoever owns the session calls `tick` several times a second.
 */
export class Session {
  private readonly ports: SessionPorts;
  private readonly nothingPlays: string;
  private readonly turnsAtOnce: boolean;
  private readonly library: Library;
  private readonly queue: Queue;
  private readonly listeners = new Set<(view: SessionView) => void>();
  /** For files that come without one. */
  private readonly analyses = new Map<string, TrackAnalysis>();
  private readonly problems = new Map<string, string>();
  /** How often the library answered after a song had not come, by track id. */
  private readonly answers = new Map<string, number>();
  /** What each deck holds, and which load put it there. */
  private readonly decks = new Map<DeckId, { readonly track: Track; readonly load: number }>();
  private state: ConductorState;
  /** No song that fits the wish will play, so the set goes on with others. */
  private isMakingDo = false;
  /** On the way to a song that fits the new mood. */
  private isTurning = false;
  /** The latest song to be played or mixed in is one that the listener asked for. */
  private isAsked = false;
  private listed: readonly Track[] = [];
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
    {
      wish = { moods: [], leftOut: [] },
      random,
      nothingPlays = WRONG_BROWSER,
      turnsAtOnce = false,
      ...options
    }: SessionOptions = {},
  ) {
    this.ports = ports;
    this.library = new Library(wish);
    this.queue = new Queue(random);
    this.nothingPlays = nothingPlays;
    this.turnsAtOnce = turnsAtOnce;
    this.state = initialState(options);
  }

  get choices(): Choices {
    const { leaving, preset } = this.state;
    return { wish: this.library.wish, leaving, preset };
  }

  /** Calls back at once and after every change, as a Svelte store does. */
  subscribe(listener: (view: SessionView) => void): () => void {
    this.listeners.add(listener);
    listener(this.view());
    return () => this.listeners.delete(listener);
  }

  /** One of the songs that fit will play, as far as we know. */
  private get canPlay(): boolean {
    return this.library.fitting.some(({ id }) => !this.problems.has(id));
  }

  view(): SessionView {
    return describeSession(
      this.state,
      {
        paused: this.paused,
        offline: this.offline,
        canPlay: this.canPlay,
        nothingPlays: this.nothingPlays,
        upcoming: this.upcoming?.track ?? null,
        trackOn: (deck) => this.decks.get(deck)?.track,
        crates: this.library.crates,
        wish: this.library.wish,
        moods: this.library.counts,
        section: this.library.section,
        songs: this.library.fitting.length,
        tracks: this.listTracks(),
        problems: this.problems,
      },
      this.ports.mixer.nowS(),
    );
  }

  /**
   * Lists the crates and takes over what is new in them, without touching the next track.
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

  /** The next song is chosen anew. The live one goes on, unless the set turns at once. */
  setWish(change: Partial<Wish>) {
    const { wish } = this.library;
    if (isSame({ ...wish, ...change }, wish)) return;
    this.library.setWish({ ...wish, ...change });
    // A song that was asked for is heard first. Once it plays, a mood is the newer wish.
    const isAwaited = this.isAsked && 'arriving' in this.state;
    this.isTurning = this.turnsAtOnce && !isAwaited && this.library.wish.moods.length > 0;
    this.offerSongs(true);
  }

  /** Looks through all versions of all songs, left out or not. What it finds can be queued. */
  search(text: string): readonly Track[] {
    return searchSongs(this.library.versions, text);
  }

  /** Plays a track after the live one, or after others that were tapped before it. */
  queueNext(track: Track) {
    const { upcoming } = this;
    const file = this.library.find(track) ?? track;
    this.problems.delete(file.id); // it may work this time
    if (upcoming?.track.id !== track.id) return this.changeQueue(() => this.queue.tap(file));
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
    if (this.isTurning) this.turn();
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

  /** What is heard of each song at this moment. Cheap enough to ask for every frame of the screen. */
  hear(): Sounding {
    const { state } = this;
    const { mixer } = this.ports;
    const heardOf = (deck: DeckId): Heard | null => {
      const track = this.decks.get(deck)?.track;
      return track ? { id: `${deck} ${track.id}`, powers: mixer.hear(deck) } : null;
    };
    return {
      live: 'live' in state ? heardOf(state.live.id) : null,
      next: 'mix' in state ? heardOf(state.mix.incoming.deck) : null,
      lagS: mixer.lagS(),
    };
  }

  /** Asks for the next song as soon as it is there, until one that fits the mood is live. */
  private turn() {
    const { state, upcoming } = this;
    // What is being mixed in was chosen before, and may have to make way as well.
    if (state.phase !== 'CRUISING' && state.phase !== 'HOLD_LOOP') return;
    // A mix asked for now would come when Build is let go, even if the mood is let go before that.
    if (state.build && !state.build.released) return;
    const live = this.decks.get(state.live.id)?.track;
    if (live && this.library.fits(live)) this.isTurning = false;
    // Without a song that fits, the set makes do with others, and there is nothing to hurry to.
    else if (!upcoming || !this.library.fits(upcoming.track)) return;
    else if (state.next.status === 'ready' && !state.mixRequested) this.mixNext();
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
        this.isAsked = this.upcoming?.tapped ?? false;
        if (this.isAsked) this.isTurning = false;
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
    if (!this.offline && isSame(crates, this.library.crates)) return;
    this.offline = false;
    const wasOn = this.library.section?.on;
    this.library.list(crates);
    // Without its playlists, the section has been turned off. After another name for one, its songs are in other files.
    const isTurnedOff = wasOn && !this.library.section?.on;
    if (isTurnedOff) this.queue.update(this.library.fitting, (track) => this.library.find(track));
    this.offerSongs(isTurnedOff);
  }

  /**
   * Gives the queue the songs that fit. What it has planned stays, unless the wish is another one. When none
   * of them will play, the set goes on with the songs from before.
   */
  private offerSongs(isNewWish = false) {
    const { fitting, keepsOrder } = this.library;
    const find = (track: Track) => this.library.find(track);
    const wasMakingDo = this.isMakingDo;
    this.isMakingDo = !this.canPlay && 'live' in this.state;
    const isOtherChoice = isNewWish || wasMakingDo || !this.queue.songs.length;
    if (isOtherChoice && !this.isMakingDo)
      return this.changeQueue(() => this.queue.open(fitting, keepsOrder));
    const songs = this.isMakingDo ? this.queue.songs.flatMap((song) => find(song) ?? []) : fitting;
    const update = () => this.queue.update(songs, find);
    // With nothing on its way, one of the new tracks may be what is missing.
    if (!this.upcoming) return this.changeQueue(update);
    update();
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
    const turn = this.queue.take() ?? this.makeDo();
    this.upcoming = turn;
    const result = turn ? await this.fetch(turn.track, load) : new Error('Nothing left to play');
    if (load !== this.load) return;
    if (!(result instanceof Error)) return this.send({ type: 'loaded', ...result });

    await this.freeLoad(load);
    if (load !== this.load) return;
    // Not `turn`: it may have been tapped while it loaded.
    const { upcoming } = this;
    this.upcoming = null;
    if (upcoming && result instanceof SourceUnreachable && !this.isToBlame(upcoming.track)) {
      this.offline = true;
      this.queue.putBack(upcoming);
      this.retryAtS = this.ports.mixer.nowS() + RETRY_S;
      void this.countAnswer(upcoming.track);
      return this.notify();
    }
    if (upcoming && result instanceof SoundNotStarted) {
      this.queue.putBack(upcoming);
      return this.send({ type: 'soundFailed' });
    }
    if (upcoming) {
      this.offline = false;
      this.answers.delete(upcoming.track.id);
      this.problems.set(upcoming.track.id, result.message);
      this.queue.markFailed(upcoming);
    }
    // With nothing left, asking again in the middle of a set would never end.
    if (upcoming || this.state.phase === 'ANALYZING') this.send({ type: 'loadFailed' });
  }

  /**
   * None of the songs that fit will play. In the middle of a set any other is better than silence, and those that
   * take no part come last.
   */
  private makeDo(): Turn | null {
    if (!('live' in this.state)) return null;
    this.isMakingDo = true;
    for (const songs of [this.library.takingPart, this.library.versions]) {
      this.queue.open(songs, this.library.isInOrder);
      const turn = this.queue.take();
      if (turn) return turn;
    }
    return null;
  }

  private isToBlame({ id }: Track): boolean {
    return (this.answers.get(id) ?? 0) >= ENOUGH_ANSWERS;
  }

  /** Does the library answer although a song did not come? Once proves little: it may just have come back. */
  private async countAnswer({ id }: Track) {
    // The list of the demo can come out of the browser's cache, which proves nothing.
    if (this.library.isInOrder) return;
    const hasAnswered = await this.ports.source.crates().then(
      () => true,
      () => false,
    );
    if (hasAnswered) this.answers.set(id, (this.answers.get(id) ?? 0) + 1);
    else this.answers.delete(id);
  }

  /** Download, decode, analyse. Returns the reason when it does not work. */
  private async fetch(track: Track, load: number): Promise<LoadedTrack | Error> {
    try {
      const file = await this.ports.source.read(track.id);
      this.offline = false;
      this.answers.delete(track.id);
      const known = file.analysis ?? this.analyses.get(track.id);
      const { deck, mono } = await this.fillDeck(track, load, file.audio, !known);
      const analysis = known ?? (mono && (await this.ports.analyser.analyse(mono)));
      if (!analysis) throw new Error('This file could not be analysed');
      if (!track.profile) {
        this.analyses.set(track.id, analysis);
        this.library.learn(track, profileOf(analysis));
        this.offerSongs();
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

  /** The same array for as long as nothing in it changes, so that nobody draws it again. */
  private listTracks(): readonly Track[] {
    if (this.library.isInOrder) return this.library.sorted;
    const { state, listed } = this;
    const live = 'live' in state ? this.decks.get(state.live.id)?.track : undefined;
    const next =
      'arriving' in state ? this.decks.get(state.arriving.id)?.track : this.upcoming?.track;
    // With few songs, the live one can come again.
    const files = new Map<string, Track>();
    for (const track of [live, next, ...this.queue.coming])
      if (track && !files.has(track.id)) files.set(track.id, track);
    const tracks = [...files.values()].slice(0, MOST_LISTED);
    const isUnchanged =
      tracks.length === listed.length && tracks.every((track, i) => track === listed[i]);
    return isUnchanged ? listed : (this.listed = tracks);
  }
}
