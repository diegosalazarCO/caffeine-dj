import { LONGEST_SILENCE_S } from '../core/conductor/state.ts';
import { MAX_FAILED_LOADS } from '../core/conductor.ts';
import {
  STYLES,
  type Pack,
  type PadLayer,
  type Part,
  type SoundId,
  type StyleId,
} from '../core/jam/loops.ts';
import type { Tap } from '../core/jam/jam.ts';
import type { LoopPlayer, LoopSource, NightBook } from '../core/jam/ports.ts';
import { isSame } from '../core/lib/same.ts';
import type { Mood } from '../core/mood.ts';
import {
  SourceUnreachable,
  type Mixer,
  type Track,
  type TrackFile,
  type TrackSource,
} from '../core/ports.ts';
import { remixesIn, type Wish } from '../core/wish.ts';
import { Jam } from './jam.ts';
import type { Board, Runner } from './player.ts';
import type { Choices, Heard, Session, Sounding } from './session.ts';
import { Shelf } from './shelf.ts';
import { LOADING, LOST, NO_SOUND, WRONG_SONGS, type SessionView } from './view.ts';

/** Lets the second song of a set wait until the loops are out of memory. */
export class HeldSource implements TrackSource {
  private readonly source: TrackSource;
  private left = Infinity;
  private waiting: { readonly go: () => void; readonly giveUp: () => void } | null = null;

  constructor(source: TrackSource) {
    this.source = source;
  }

  /** From now on only so many reads go through, and the others wait. */
  hold(after: number) {
    this.left = after;
    this.letGo();
  }

  release() {
    this.hold(Infinity);
  }

  /** Nobody wants the song any more that waits. Else it would come in the way of the next one that is let through. */
  forget() {
    this.waiting?.giveUp();
    this.waiting = null;
  }

  /** Somebody wants a song and does not get it. */
  get isWaiting(): boolean {
    return this.waiting !== null;
  }

  crates() {
    return this.source.crates();
  }

  /** While nothing is held, the promise is that of the source itself, so nobody can tell the difference. */
  read(trackId: string): Promise<TrackFile> {
    // Only the latest call matters.
    this.forget();
    if (this.left > 0) return this.pass(trackId);
    return new Promise<void>((go, reject) => {
      const giveUp = () => reject(new SourceUnreachable('Another song is wanted'));
      this.waiting = { go, giveUp };
    }).then(() => this.pass(trackId));
  }

  private pass(trackId: string): Promise<TrackFile> {
    this.left--;
    return this.source.read(trackId);
  }

  private letGo() {
    if (this.left <= 0) return;
    this.waiting?.go();
    this.waiting = null;
  }
}

export interface BoothParts {
  readonly mixer: Mixer;
  /** Built on `held`. */
  readonly session: Session;
  readonly held: HeldSource;
  readonly player: LoopPlayer;
  readonly loops: LoopSource;
  readonly nights: NightBook;
  /** Math.random. Draws the seed of each evening. */
  readonly random: () => number;
  /** The Remixer was chosen last time. Null: nobody has chosen yet, so it plays if there are loops. */
  readonly remixes: boolean | null;
  /** The genres without loops are not shown. Else each has its pad, which says so. */
  readonly hidesMissing?: boolean;
}

/** Whoever changes their mind within this time hears nothing of it. */
const SECOND_THOUGHTS_S = 1;
/** The songs fade out for 2 s, and the band comes in when they are nearly gone. */
const OVERLAP_FROM_S = 1.2;
/** How often the loops are asked for again while the Mac does not answer. */
const RETRY_S = 5;
/** How long it says why the other DJ did not take over. */
const REFUSAL_S = 10;

const NO_TRACKS: readonly Track[] = [];
const NO_PROBLEMS: ReadonlyMap<string, string> = new Map();
const NO_MOODS: ReadonlyMap<Mood, number> = new Map();

/** Both DJs and the one who decides which of them plays. The only place that knows about both. */
export class Booth implements Runner, Board {
  private readonly parts: BoothParts;
  private readonly session: Session;
  private readonly shelf: Shelf;
  private readonly listeners = new Set<(view: SessionView) => void>();
  /** The loops of the live Remixer. Without them there is only the session, and everything goes to it. */
  private pack: Pack | null = null;
  /** How many songs its loops are from. */
  private songCount = 0;
  /** The latest answer of the Mac. It counts as soon as no loop and no recorded remix plays. */
  private offered: Pack | null = null;
  /** Counts the questions for it. An answer to any but the latest is out of date. */
  private asked = 0;
  private hasAnswered = false;
  private askAgainAtS = Infinity;
  /** The Remixer is chosen. */
  private remixes: boolean;
  /** By the listener, now or last time. */
  private isChosen: boolean;
  /** The Remixer was tapped before anybody knew whether there are loops. They come in then, also while a song plays. */
  private isAwaited = false;
  /**
   * The genres that are locked in, in the order of `STYLES`. The session has them too, but it forgets them in a library
   * without recorded remixes.
   */
  private styles: readonly StyleId[];
  private chosenAtS = -Infinity;
  /** The evening that plays, or the next one. Only while the Remixer is chosen, or still plays. */
  private jam: Jam | null = null;
  /** An evening rings out, and its loops are still in memory. */
  private isRinging = false;
  /** When the songs began to fade out for the live Remixer. */
  private fadeFromS: number | null = null;
  /** The first song was asked for while the loops go on. */
  private isHandingOver = false;
  private openingSinceS = 0;
  /** Why nothing plays, or why the other DJ did not take over. */
  private trouble: { readonly words: string; readonly untilS: number } | null = null;
  private isActing = false;
  /** The wish that was shown last, and the one of the session that it was made of. */
  private shown: { readonly of: Wish; readonly wish: Wish } | null = null;

  constructor(parts: BoothParts) {
    this.parts = parts;
    this.session = parts.session;
    this.remixes = parts.remixes ?? true;
    this.isChosen = parts.remixes !== null;
    this.styles = inOrder(this.session.choices.wish!.remixer?.styles ?? []);
    // The next tick can be a second away. The first beat should not wait for it, and neither should a tap.
    const goOn = () => this.jam?.isWaiting && this.act(() => this.jam?.tick());
    this.shelf = new Shelf(parts.player, parts.loops, goOn);
    this.session.subscribe(() => this.act());
  }

  /** The listener has chosen a DJ, so which one is on is worth remembering. */
  get hasChosenDj(): boolean {
    return this.isChosen;
  }

  /** The genres that are locked in are in it also while there are no loops, as those can come back. */
  get choices(): Choices {
    const { styles, remixes: on, session } = this;
    const wish = this.shownWish(session.choices.wish!);
    // A choice outlives an evening without loops.
    const isComplete = wish.remixer !== undefined || !this.isChosen;
    if (isComplete && isSame(wish.remixer?.styles ?? [], styles))
      return { ...session.choices, wish };
    const remixer = { on, chosen: [], ...wish.remixer, styles };
    return { ...session.choices, wish: { ...wish, remixer } };
  }

  /** Calls back at once and after every change, as a Svelte store does. */
  subscribe(listener: (view: SessionView) => void): () => void {
    this.listeners.add(listener);
    listener(this.view());
    return () => this.listeners.delete(listener);
  }

  async refresh(): Promise<void> {
    await Promise.all([this.session.refresh(), this.askForLoops()]);
  }

  lose() {
    this.shelf.lose();
    this.session.lose();
  }

  /** Whoever says nothing about the genres leaves them as they are. */
  setWish({ remixer, ...change }: Partial<Wish>) {
    const { styles } = remixer ?? {};
    if (remixer) this.isChosen = true;
    if (styles) this.act(() => this.lockIn(styles));
    if (!this.pack) {
      if (remixer) this.remixes = this.isAwaited = remixer.on;
      // Without recorded remixes the session has one DJ. The choice is for the loops, and goes with them if they never come.
      const { crates } = this.session.view();
      const isForLoops = crates.length > 0 && !remixesIn(crates).length;
      this.session.setWish({ ...change, ...(remixer && !isForLoops && { remixer }) });
      // The session has nothing to tell of a choice that it does not know.
      return this.act();
    }
    if (remixer) this.act(() => this.choose(remixer.on));
    this.session.setWish(change);
  }

  search(text: string) {
    return this.session.search(text);
  }

  queueNext(track: Track) {
    this.session.queueNext(track);
  }

  /** Has to be called inside the listener's tap, which is what unlocks the sound. */
  start() {
    if (!this.view().canStart) return;
    if (!this.isLive) return this.session.start();
    void this.session.setPaused(false);
    this.act(() => {
      this.trouble = null;
      this.shelf.forgive();
      this.open(this.jam!);
    });
  }

  setPaused(paused: boolean): Promise<void> {
    return this.session.setPaused(paused);
  }

  mixNext() {
    if (!this.jam) return this.session.mixNext();
    if (this.view().canMixNext) this.tap({ type: 'next' });
  }

  setPreset(...choice: Parameters<Session['setPreset']>) {
    this.session.setPreset(...choice);
  }

  setLeaving(...choice: Parameters<Session['setLeaving']>) {
    this.session.setLeaving(...choice);
  }

  holdBuild(held: boolean) {
    // Whoever plays has it. Letting go is for both, as the other one may have begun it.
    this.jam?.holdBuild(held);
    if (this.jam?.phase !== 'playing' || !held) this.session.holdBuild(held);
  }

  movePad(x: number, y: number) {
    this.session.movePad(x, y);
  }

  releasePad() {
    if (this.jam?.phase === 'playing') this.parts.mixer.releasePad(this.jam.padHomeS());
    else this.session.releasePad();
  }

  hear(): Sounding {
    if (this.jam?.phase !== 'playing') return this.session.hear();
    const { mixer } = this.parts;
    const { live, next } = this.jam.heard();
    const heardAs = (id: string): Heard => ({ id, powers: mixer.hear('A') });
    return { live: heardAs(live), next: next === null ? null : heardAs(next), lagS: mixer.lagS() };
  }

  tick() {
    this.act(() => {
      this.session.tick();
      if (this.nowS() >= this.askAgainAtS) void this.askForLoops();
      this.jam?.tick();
    });
  }

  lock(style: StyleId) {
    if (!this.isLive || !this.pack!.styles.includes(style)) return;
    const others = this.styles.filter((each) => each !== style);
    const isLocked = others.length < this.styles.length;
    this.act(() => this.lockIn(isLocked ? others : [...others, style]));
  }

  browse(step: 1 | -1) {
    this.tap({ type: 'browse', step });
  }

  swap(part: Part) {
    this.tap({ type: 'swap', part });
  }

  again() {
    this.tap({ type: 'again' });
  }

  toggle(layer: PadLayer) {
    this.tap({ type: 'layer', layer });
  }

  put(sound: SoundId) {
    this.tap({ type: 'loop', sound });
  }

  guest() {
    this.tap({ type: 'guest' });
  }

  drop() {
    this.tap({ type: 'drop' });
  }

  view(): SessionView {
    const songs = this.session.view();
    const wish = this.shownWish(songs.wish);
    // Until the Mac has said whether it has loops, nobody can tell what a start would play.
    if (!this.pack && !this.isOpen(songs.wish))
      return wish === songs.wish ? songs : { ...songs, wish };
    if (!this.pack) {
      const offline = songs.offline || this.shelf.isAway;
      const message = songs.message ?? (offline ? LOST : LOADING);
      return { ...songs, wish, offline, message, canStart: false };
    }
    const { jam } = this;
    if (!this.remixes) {
      if (!jam) return { ...songs, wish };
      if (jam.phase !== 'playing')
        return { ...songs, wish, phase: 'ANALYZING', message: LOADING, canStart: false };
      // The loops go on until the first song is there.
      const { next, ...moment } = jam.moment();
      return {
        ...{ ...songs, wish, ...moment, next: songs.next ?? next },
        ...{ message: songs.message ?? LOADING, canStart: false, canMixNext: false },
      };
    }
    const offline = songs.offline || this.shelf.isAway;
    const shown: SessionView = {
      ...songs,
      ...{ wish, offline, songs: this.songCount, jam: jam?.pads() ?? null },
      ...{ tracks: NO_TRACKS, problems: NO_PROBLEMS, section: null, moods: NO_MOODS },
      ...{ canStart: false, canMixNext: false },
    };
    const trouble = this.trouble?.words;
    const words = trouble ?? (offline ? LOST : null);
    if (jam?.phase === 'playing') {
      const moment = jam.moment();
      return { ...shown, ...moment, message: trouble ?? moment.message ?? words };
    }
    if (songs.live) return { ...shown, message: words ?? LOADING };
    if (jam?.phase === 'opening')
      return { ...shown, phase: 'ANALYZING', message: words ?? LOADING };
    return { ...shown, phase: 'IDLE', message: words, canStart: jam !== null };
  }

  /** The Remixer is chosen and has loops. */
  private get isLive(): boolean {
    return this.pack !== null && this.remixes;
  }

  /** Nobody knows yet whether there are loops, and with them the Remixer would play. */
  private isOpen({ remixer }: Wish): boolean {
    return !this.hasAnswered && this.remixes && !(remixer && this.isChosen);
  }

  private nowS(): number {
    return this.parts.mixer.nowS();
  }

  /** The session does not know about the live Remixer, so the wish that it has says too little. */
  private shownWish(wish: Wish): Wish {
    // Until it is known whether there are loops, a choice should not be forgotten.
    if (!this.pack && !(this.isChosen && !this.hasAnswered && !wish.remixer)) return wish;
    const { shown, remixes: on, styles } = this;
    const { remixer } = shown?.wish ?? {};
    if (shown?.of === wish && remixer!.on === on && remixer!.styles === styles) return shown.wish;
    this.shown = { of: wish, wish: { ...wish, remixer: { on, chosen: [], styles } } };
    return this.shown.wish;
  }

  private async askForLoops() {
    const question = ++this.asked;
    this.askAgainAtS = Infinity;
    try {
      const pack = await this.parts.loops.pack();
      if (question !== this.asked) return;
      if (!isSamePack(pack, this.offered)) this.offered = pack;
      this.shelf.find();
    } catch (error) {
      if (question !== this.asked) return;
      if (error instanceof SourceUnreachable) {
        this.shelf.lose();
        this.askAgainAtS = this.nowS() + RETRY_S;
        return this.act();
      }
      // Loops that nobody can read are no loops. The songs can still be played.
      this.hasAnswered = true;
      this.act();
      throw error;
    }
    this.hasAnswered = true;
    // Loops that are made later this evening do not cut in for a tap that nobody remembers.
    if (!this.offered) this.isAwaited = false;
    this.act();
  }

  private tap(tap: Tap) {
    if (this.isLive) this.act(() => this.jam?.tap(tap));
  }

  /** Does something, sees to it that the right DJ plays, and then tells everybody once. */
  private act(work: () => void = () => {}) {
    if (this.isActing) return work();
    this.isActing = true;
    try {
      work();
      this.direct();
    } finally {
      this.isActing = false;
    }
    if (!this.listeners.size) return;
    const view = this.view();
    for (const listener of this.listeners) listener(view);
  }

  private choose(remixes: boolean) {
    if (remixes === this.remixes) return;
    this.remixes = remixes;
    this.chosenAtS = this.nowS();
    this.trouble = null;
  }

  private lockIn(styles: readonly StyleId[]) {
    const locked = inOrder(styles);
    // The wish that is shown stays the same object until something changes.
    if (isSame(locked, this.styles)) return;
    this.styles = locked;
    this.jam?.lock(locked);
  }

  /**
   * Brings the DJ who was chosen to the decks. Looks only at how things are now, so it does not matter how they came to be
   * so, nor how often the listener changed their mind.
   */
  private direct() {
    const { session, held } = this.parts;
    this.takePack();
    if (this.pack) this.bringTheChosen();
    // Also when the loops are gone from the Mac while the first song waits for them to end.
    const isRoom = !this.isLive && !this.jam && !this.isRinging && this.shelf.isEmpty;
    if (isRoom) held.release();
    // The first song did not play, so another one may come in its place.
    else if (held.isWaiting && session.view().phase === 'ANALYZING') held.hold(1);
  }

  private bringTheChosen() {
    const { session } = this;
    if (this.trouble && this.nowS() >= this.trouble.untilS) this.trouble = null;
    if (this.remixes) this.jam ??= this.newJam();
    const { paused } = session.view();
    // A change needs the clock, which stands still now.
    if (!paused && this.remixes) this.bringLoops(this.jam!);
    if (!this.remixes && this.jam) this.bringSongs(this.jam, paused);
    const { mayDecode } = this.shelf;
    this.shelf.mayDecode = session.songsHeld < 2 && !this.isRinging;
    if (this.shelf.mayDecode && !mayDecode) this.shelf.work();
  }

  private async leaveSongs(): Promise<void> {
    const gone = this.session.leave();
    this.parts.held.forget();
    await gone;
  }

  private bringLoops(jam: Jam) {
    const { session } = this;
    const { phase, live } = session.view();
    if (jam.phase === 'playing') {
      // They changed their mind before the first song was there.
      if (phase !== 'IDLE') void this.leaveSongs();
      this.isHandingOver = false;
      return;
    }
    if (phase !== 'IDLE') {
      // The song that plays waits for the opening, so now it has to be one that can be had.
      if (live && this.isSettled && !jam.isHeld) jam.makeDo();
      if (live && !(this.isSettled && jam.isHeld && session.canLeave && !this.isRinging)) return;
      // A roll would go on over the first loops. Without it the next song can come in at once, and then it is too late.
      session.holdBuild(false);
      if (live && !session.canLeave) return;
      this.fadeFromS = live ? this.nowS() : null;
      // What went wrong earlier says nothing about these loops, and nobody could tap again before the music stops.
      this.shelf.forgive();
      void this.leaveSongs().then(() => this.act());
      this.open(jam);
    }
    if (jam.phase === 'opening') this.begin(jam);
  }

  private open(jam: Jam) {
    this.openingSinceS = this.nowS();
    jam.open({ isUrgent: this.fadeFromS !== null });
  }

  private begin(jam: Jam) {
    const { fadeFromS, shelf } = this;
    const notBeforeS = fadeFromS === null ? 0 : fadeFromS + OVERLAP_FROM_S;
    if (!this.isRinging && jam.begin(notBeforeS)) {
      this.fadeFromS = null;
      return;
    }
    const isUseless = !shelf.ready.size && shelf.brokenCount >= MAX_FAILED_LOADS;
    if (shelf.hasNoSound) this.giveUp(jam, NO_SOUND);
    else if (isUseless) this.giveUp(jam, WRONG_SONGS);
    else if (this.nowS() >= this.openingSinceS + LONGEST_SILENCE_S) this.giveUp(jam, LOST);
  }

  /** Nothing plays, and it says why. */
  private giveUp(jam: Jam, words: string) {
    this.trouble = { words, untilS: Infinity };
    this.fadeFromS = null;
    jam.callOff();
  }

  private bringSongs(jam: Jam, paused: boolean) {
    const { session } = this;
    // A song fades out already, and only the loops are sure to follow it. The next song takes over from them.
    const isOnItsWay = jam.phase === 'opening' && this.fadeFromS !== null;
    if (isOnItsWay && !paused) this.begin(jam);
    if (isOnItsWay && jam.phase !== 'waiting') return;
    if (jam.phase !== 'playing') {
      const isWanted = (jam.phase === 'opening' || isOnItsWay) && !paused;
      jam.callOff();
      this.jam = this.fadeFromS = null;
      // The other DJ was asked to play and had not begun.
      if (isWanted) this.startSongs();
      return;
    }
    if (paused) return;
    const { live, phase } = session.view();
    if (live) return this.ringOut(jam);
    if (phase !== 'IDLE') return;
    if (!this.isHandingOver) {
      if (!this.isSettled) return;
      this.isHandingOver = true;
      this.startSongs();
      if (session.view().phase !== 'IDLE') return;
    }
    // None of them will play, so the loops go on.
    this.isHandingOver = false;
    this.remixes = true;
    const words = session.view().message ?? WRONG_SONGS;
    this.trouble = { words, untilS: this.nowS() + REFUSAL_S };
  }

  /** The first one can come while the loops are in memory, the second one has to wait. */
  private startSongs() {
    this.parts.held.hold(1);
    this.session.start();
  }

  private ringOut(jam: Jam) {
    this.jam = null;
    this.isHandingOver = false;
    this.isRinging = true;
    void jam.leave().then(() => {
      this.isRinging = false;
      this.act();
    });
  }

  /** The listener has had the time to change their mind again. */
  private get isSettled(): boolean {
    return this.nowS() >= this.chosenAtS + SECOND_THOUGHTS_S;
  }

  private newJam(): Jam {
    const { player, mixer, nights, random, hidesMissing } = this.parts;
    const { shelf, pack, styles: locked } = this;
    return new Jam({ player, mixer, nights, random, shelf, pack: pack!, locked, hidesMissing });
  }

  /**
   * Changes to the loops that the Mac offers now, unless something plays that would break off. An evening goes on with its
   * own loops, as far as they can still be had.
   */
  private takePack() {
    const { offered, pack, session } = this;
    const { phase, wish } = session.view();
    const isBusy = this.isRinging || (this.jam !== null && this.jam.phase !== 'waiting');
    if (this.jam?.phase === 'playing') this.shelf.offer(offered);
    if (isBusy || offered === pack) return this.keepRecordingsOut();
    // A recorded remix plays to its end, or until the listener chooses the other DJ.
    if (!pack && phase !== 'IDLE' && wish.remixer?.on) return;
    this.pack = offered;
    this.jam = null;
    if (offered) {
      this.shelf.open(offered);
      this.songCount = new Set([...offered.loops.values()].map(({ songId }) => songId)).size;
      // Beside recorded remixes the session has the Selector on, although nobody asked for it.
      const isWanted = (this.isChosen ? wish.remixer?.on : undefined) ?? this.remixes;
      if (!pack) this.remixes = isWanted && (phase === 'IDLE' || this.isAwaited);
      // The song goes on, but nobody chose the Selector.
      if (isWanted && !this.remixes) this.isChosen = false;
      this.keepRecordingsOut();
    } else if (this.remixes && wish.remixer) {
      session.setWish({ remixer: { ...wish.remixer, on: true } });
    }
  }

  /** With loops, the recorded remixes are not played any more. */
  private keepRecordingsOut() {
    const { remixer } = this.session.choices.wish!;
    if (this.pack && remixer?.on) this.session.setWish({ remixer: { ...remixer, on: false } });
  }
}

const inOrder = (styles: readonly StyleId[]): readonly StyleId[] =>
  STYLES.filter((style) => styles.includes(style));

function isSamePack(a: Pack | null, b: Pack | null): boolean {
  if (!a || !b) return a === b;
  return isSame([...a.loops], [...b.loops]) && isSame([...a.effects], [...b.effects]);
}
