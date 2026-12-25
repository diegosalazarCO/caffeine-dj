import {
  bandGenres,
  initialState,
  padHomeS,
  step,
  type Command,
  type ConductorState,
  type Happening,
  type SetOptions,
} from '../core/conductor.ts';
import { canFade } from '../core/conductor/leave.ts';
import { memory } from '../core/conductor/state.ts';
import type { DeckId, Leaving } from '../core/deck.ts';
import type { Genre } from '../core/genre.ts';
import { PHRASE_BARS, wholeBars } from '../core/grid.ts';
import { isSame } from '../core/lib/same.ts';
import {
  SoundNotStarted,
  SourceUnreachable,
  type Crate,
  type Mixer,
  type Track,
  type TrackSource,
} from '../core/ports.ts';
import { asPart } from '../core/track.ts';
import { profileOf } from '../core/profile.ts';
import type { LoadedTrack } from '../core/transition.ts';
import type { Preset } from '../core/style.ts';
import type { Wish } from '../core/wish.ts';
import { Decks } from './decks.ts';
import { Library } from './library.ts';
import { Queue, type Turn } from './queue.ts';
import { searchSongs } from './search.ts';
import { describeSession, WRONG_BROWSER, type SessionView } from './view.ts';

export interface SessionPorts {
  readonly mixer: Mixer;
  readonly source: TrackSource;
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
  private readonly problems = new Map<string, string>();
  /** How often the library answered after a song had not come, by track id. */
  private readonly answers = new Map<string, number>();
  private readonly decks: Decks;
  private state: ConductorState;
  /** No song that fits the wish will play, so the set goes on with others. */
  private isMakingDo = false;
  /** From the first song on, also while the library is away and nothing plays. */
  private isUnderWay = false;
  /** On the way to a song that fits the new mood. */
  private isTurning = false;
  /** The latest song to be played or mixed in is one that the listener asked for. */
  private isAsked = false;
  private listed: readonly Track[] = [];
  private paused = false;
  private offline = false;
  /** A wish came while the library was away, and the song that was ready stayed. */
  private isHeldBack = false;
  private retryAtS = Infinity;
  private relistAtS = Infinity;
  /** The latest listing that has begun, and the one that waits for it. */
  private listing: Promise<unknown> = Promise.resolve();
  private nextListing: Promise<void> | null = null;
  /** Counts loads. The result of any but the latest is no longer wanted. */
  private load = 0;
  /** The next track, as long as it can still be replaced. */
  private upcoming: Turn | null = null;
  /** What the band was last told to get ready for. It keeps that until it is told something else. */
  private bandGenres: readonly Genre[] | null = null;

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
    this.decks = new Decks(ports.mixer);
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
        trackOn: (deck) => this.decks.trackOn(deck),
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

  /** The library does not answer. The next listing that arrives says that it is back. */
  lose() {
    this.offline = true;
    this.notify();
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
    this.paused = false;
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
    this.prepareBand();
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

  /**
   * The other DJ takes over. Fades out for 2 s, forgets the next song and is as before the first start. What was chosen
   * stays. Resolves when both decks are empty.
   */
  async leave(): Promise<void> {
    // The song that waits is silent, so it goes at once. One that is in a mix fades out with the other.
    if (this.upcoming) this.evictNext();
    this.load++;
    this.retryAtS = Infinity;
    this.state = initialState(memory(this.state));
    this.isMakingDo = this.isUnderWay = this.isTurning = this.isAsked = this.isHeldBack = false;
    // The other DJ needs the memory.
    this.readyBandFor([]);
    this.notify();
    await this.decks.clear();
  }

  /**
   * False while nobody could take over without a gap: a song that is being unpacked cannot be stopped, and neither can the
   * end of a mix that comes in a moment.
   */
  get canLeave(): boolean {
    const { state } = this;
    if ('mix' in state) return canFade(state.mix, this.ports.mixer.nowS());
    return !('next' in state && state.next.status === 'loading' && this.songsHeld === 2);
  }

  /** How many songs take memory. */
  get songsHeld(): number {
    return this.decks.count;
  }

  /** What is heard of each song at this moment. Cheap enough to ask for every frame of the screen. */
  hear(): Sounding {
    const { state } = this;
    const { mixer } = this.ports;
    const heardOf = (deck: DeckId): Heard | null => {
      const track = this.decks.trackOn(deck);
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
    const live = this.decks.trackOn(state.live.id);
    if (live && this.library.fits(live)) this.isTurning = false;
    // Without a song that fits, the set makes do with others, and there is nothing to hurry to.
    else if (!upcoming || !this.library.fits(upcoming.track)) return;
    else if (state.next.status === 'ready' && !state.mixRequested) this.mixNext();
  }

  private send(happening: Happening) {
    const [state, commands] = step(this.state, { ...happening, now: this.ports.mixer.nowS() });
    this.state = state;
    if ('live' in state) this.isUnderWay = true;
    else if (state.phase === 'IDLE') this.isUnderWay = false;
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
        return void this.decks.free(command.deck).then(() => this.send({ type: 'deckReleased' }));
      case 'stop':
        void this.decks.fadeOut(command.deck);
        void this.decks.free(command.deck);
        // The set goes on with the song that is on its way. With none it asks once more, or it would wait in vain.
        if (!this.upcoming && this.retryAtS === Infinity) void this.loadNext();
        return;
      case 'play':
      case 'mix':
        this.isHeldBack = false;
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
    const { section, remixer } = this.library.wish;
    this.library.list(crates);
    const { wish } = this.library;
    // Without its playlists, the section has been turned off, and so has the Remixer without remixes. After another name
    // for one, its songs are in other files.
    const isTurnedOff =
      (section?.on && !wish.section?.on) || (remixer?.on && !wish.remixer?.on) || false;
    if (isTurnedOff) this.queue.update(this.library.fitting, (track) => this.library.find(track));
    const { upcoming, isHeldBack } = this;
    this.isHeldBack = false;
    const isOutdated = isHeldBack && upcoming !== null && !this.library.fits(upcoming.track);
    this.offerSongs(isTurnedOff || isOutdated);
    // What was tapped in the meantime comes first now.
    if (isHeldBack && !isOutdated) this.changeQueue(() => {});
  }

  /**
   * Gives the queue the songs that fit. What it has planned stays, unless the wish is another one. When none
   * of them will play, the set goes on with the songs from before.
   */
  private offerSongs(isNewWish = false) {
    const { fitting, keepsOrder } = this.library;
    const find = (track: Track) => this.library.find(track);
    const wasMakingDo = this.isMakingDo;
    this.isMakingDo = !this.canPlay && this.isUnderWay;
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
    const { upcoming, state } = this;
    const isOnAir = state.phase === 'CRUISING' || state.phase === 'HOLD_LOOP';
    // The first track of a set is already on its way, unless nobody can fetch it now.
    const canReplace = isOnAir || (this.offline && state.phase === 'ANALYZING');
    // A song that is there is worth more than another one that nobody can fetch.
    const isPrecious = this.offline && isOnAir && state.next.status === 'ready';
    // A tapped track stays first in line.
    const replaces = canReplace && !upcoming?.tapped && !isPrecious;
    if (isPrecious && !upcoming?.tapped) this.isHeldBack = true;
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
    void this.decks.freeLoad(dropped);
  }

  private async loadNext() {
    const load = ++this.load;
    this.retryAtS = Infinity;
    const turn = this.queue.take() ?? this.makeDo();
    this.upcoming = turn;
    const result = turn ? await this.fetch(turn.track, load) : new Error('Nothing left to play');
    // The song that ran out may still fade away, and nothing is in time with it.
    if (this.state.phase === 'ANALYZING') await this.decks.settled();
    if (load !== this.load) return;
    if (!(result instanceof Error)) {
      this.send({ type: 'loaded', ...result });
      return this.prepareBand();
    }

    await this.decks.freeLoad(load);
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
    this.send({ type: upcoming ? 'loadFailed' : 'nothingLeft' });
  }

  /**
   * None of the songs that fit will play. In the middle of a set any other is better than silence, and those that
   * take no part come last.
   */
  private makeDo(): Turn | null {
    if (!this.isUnderWay) return null;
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

  /** Our own band may lead to the song that is ready. Once a mix is sent, it plays with what it has. */
  private prepareBand() {
    if (this.state.phase === 'CRUISING') this.readyBandFor(bandGenres(this.state));
  }

  private readyBandFor(genres: readonly Genre[]) {
    if (isSame(genres, this.bandGenres)) return;
    this.bandGenres = genres;
    void this.ports.mixer.prepareBand(genres);
  }

  /** Download and decode. Returns the reason when it does not work. */
  private async fetch(track: Track, load: number): Promise<LoadedTrack | Error> {
    try {
      const { audio, analysis } = await this.ports.source.read(track.id);
      this.offline = false;
      this.answers.delete(track.id);
      const deck = await this.decks.fill(track, audio, load, () => load === this.load);
      if (!track.profile) {
        this.library.learn(track, profileOf(analysis));
        this.offerSongs();
      }
      if (wholeBars(analysis) < PHRASE_BARS) throw new Error('Too short to mix');
      this.problems.delete(track.id);
      return { deck, analysis: this.library.isPart(track) ? asPart(analysis) : analysis };
    } catch (error) {
      return error instanceof Error ? error : new Error(String(error));
    }
  }

  /** The same array for as long as nothing in it changes, so that nobody draws it again. */
  private listTracks(): readonly Track[] {
    if (this.library.isInOrder) return this.library.sorted;
    const { state, listed } = this;
    const live = 'live' in state ? this.decks.trackOn(state.live.id) : undefined;
    const next = 'arriving' in state ? this.decks.trackOn(state.arriving.id) : this.upcoming?.track;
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
