import { PAD_HOME_S } from '../core/conductor.ts';
import { buildPlan } from '../core/conductor/build.ts';
import { EFFECT_LEAD_S } from '../core/conductor/state.ts';
import { openingOf } from '../core/jam/hand.ts';
import {
  canBrowse,
  keepsOf,
  momentAt,
  newJam,
  nextVariation,
  nightOf,
  stepJam,
  wantsOf,
  type Hand,
  type JamEvent,
  type JamState,
  type Tap,
} from '../core/jam/jam.ts';
import {
  BAR_BEATS,
  ROOMS,
  SAMPLE_RATE,
  type Pack,
  type SoundId,
  type StyleId,
} from '../core/jam/loops.ts';
import type { LoopPlayer, NightBook } from '../core/jam/ports.ts';
import { beatOf, frameOf, type Beat } from '../core/jam/score.ts';
import { isSame } from '../core/lib/same.ts';
import type { Mixer } from '../core/ports.ts';
import {
  describeBeforeStart,
  describeJam,
  describeJamMoment,
  variationsHeard,
  type JamMoment,
  type Stock,
} from './describe-jam.ts';
import type { JamView } from './jam-view.ts';
import type { Shelf } from './shelf.ts';

/** Least notice for the first score, and for the end. */
const LEAD_S = 0.2;
const LEAVE_LEAD_S = 0.12;
/** A roll that tightens lasts so long, and then up to the next bar line. */
const BUILD_BEATS = 16;

export interface JamParts {
  readonly player: LoopPlayer;
  readonly mixer: Pick<Mixer, 'run'>;
  readonly shelf: Shelf;
  readonly nights: NightBook;
  readonly pack: Pack;
  /** The genres that are locked in at first. None at all means every one. */
  readonly locked: readonly StyleId[];
  /** Math.random. */
  readonly random: () => number;
  /** See `BoothParts`. */
  readonly hidesMissing?: boolean | undefined;
}

/** A Build that is held, or about to end. */
interface RunningBuild {
  readonly from: Beat;
  readonly end: Beat;
  readonly released: boolean;
}

type Happening = JamEvent extends infer Event
  ? Event extends JamEvent
    ? Omit<Event, 'nowFrame' | 'ready' | 'atHand'>
    : never
  : never;

const NOTHING: ReadonlySet<SoundId> = new Set();

/**
 * One evening of the live Remixer, from the choice of its first loops to its last beat. It asks the DJ what to play, gets
 * the loops for it and sends the scores to the player.
 */
export class Jam {
  /**
   * `waiting` for the listener or for the other DJ to go, with the files of its opening. `opening`: the first loops are
   * being decoded.
   */
  phase: 'waiting' | 'opening' | 'playing' | 'over' = 'waiting';
  private readonly parts: JamParts;
  private state: JamState;
  /** A song fades out already, so the evening can only open with what the phone holds. */
  private isUrgent = false;
  private build: RunningBuild | null = null;
  /** When the DJ looked last, and the longest it ever had to wait for that. */
  private lookedFrame: number | null = null;
  private longestWaitFrames = 0;
  /** The phrase in which the night book was written last. */
  private notedAt: Beat | null = null;
  /** Came for one that could not be had any more, so the listener did not choose it. */
  private standIn: Hand | null = null;

  constructor(parts: JamParts) {
    this.parts = parts;
    const { pack, locked, nights, random } = parts;
    const seed = Math.floor(random() * 2 ** 32);
    this.state = newJam({ pack, seed, nights: nights.past(), locked });
    this.tick();
  }

  /** From now on its loops are decoded. */
  open({ isUrgent }: { readonly isUrgent: boolean }) {
    this.isUrgent = isUrgent;
    if (this.phase === 'waiting') this.phase = 'opening';
    this.tick();
  }

  /** The opening is on the phone, so the Mac is not needed any more to begin. */
  get isHeld(): boolean {
    const { shelf, pack } = this.parts;
    return openingOf(pack, this.state.next.hand).every((id) => shelf.holds(id));
  }

  /** The first beat, or something that was tapped, waits for loops that are not decoded yet. */
  get isWaiting(): boolean {
    return this.phase === 'opening' || (this.phase === 'playing' && this.state.waiting.length > 0);
  }

  /** The first beat is heard at this time, or as soon as possible. False while the opening is not decoded. */
  begin(notBeforeS = 0): boolean {
    const atFrame = Math.round(Math.max(notBeforeS, this.nowS() + LEAD_S) * SAMPLE_RATE);
    this.step({ type: 'start', atFrame });
    return this.phase === 'playing';
  }

  tick() {
    // Nobody is in a hurry yet, so what the listener put together waits for a Mac that is only away for a moment.
    const isPatient = this.phase === 'waiting' && this.parts.shelf.isAway;
    if (this.phase !== 'playing' && !isPatient) return this.makeDo();
    this.step({ type: 'tick' });
    if (this.phase === 'playing') this.replaceLost();
  }

  /** Before the start: opens with something else if a part of the opening cannot be had now. */
  makeDo() {
    // With nothing decoded the DJ cannot start, but it sees to it that what opens can be had.
    this.step({ type: 'start', atFrame: 0 }, NOTHING);
  }

  /** Before the start, those that are about what comes next count for what opens. The others do nothing then. */
  tap(tap: Tap) {
    this.step({ type: 'tap', tap });
  }

  /** From now on only these genres are played. None at all means every one. */
  lock(styles: readonly StyleId[]) {
    if (!isSame(styles, this.state.locked)) this.tap({ type: 'lock', styles });
  }

  /** Back to waiting, with nothing decoded. */
  callOff() {
    this.phase = 'waiting';
    this.isUrgent = false;
    this.parts.shelf.clear();
  }

  /** Ends on the next beat. Resolves when nothing is heard and no loop is decoded any more. */
  async leave(): Promise<void> {
    this.phase = 'over';
    const { player, shelf } = this.parts;
    const beat = Math.ceil(this.beatAt(this.nowS() + LEAVE_LEAD_S));
    if (this.build && beat < this.build.end) this.endBuildAt(beat);
    shelf.tend({ keeps: [], wants: [], played: this.state.clips.map(({ sound }) => sound) });
    await player.leave(frameOf(this.state.tempo, beat));
    shelf.clear();
  }

  holdBuild(held: boolean) {
    if (this.phase !== 'playing') return;
    if (held) this.startBuild();
    else this.releaseBuild();
  }

  /** The first quarter beat on which the pad can be neutral after the listener lets go. */
  padHomeS(): number {
    const beat = Math.ceil(this.beatAt(this.nowS() + PAD_HOME_S) * 4) / 4;
    return this.timeOf(beat);
  }

  /** What plays, for the parts of the screen that know songs. Only while it plays. */
  moment(): JamMoment {
    const { player, shelf } = this.parts;
    return describeJamMoment(this.state, shelf.ready, player.nowFrame());
  }

  pads(): JamView {
    const { player, shelf, hidesMissing = false } = this.parts;
    const longestWaitS = this.longestWaitFrames / SAMPLE_RATE;
    const stock: Stock = {
      ...{ ready: shelf.ready, atHand: this.atHand, holds: (id) => shelf.holds(id) },
      ...{ standIn: this.standIn, report: { ...player.report, longestWaitS } },
      hidesMissing,
    };
    if (this.phase !== 'playing') return describeBeforeStart(this.state, stock);
    return describeJam(this.state, stock, player.nowFrame());
  }

  /** Cheaper than `moment`, for every frame of the screen. */
  heard() {
    return variationsHeard(this.state, this.parts.player.nowFrame());
  }

  /** What the DJ may plan with. */
  private get atHand(): ReadonlySet<SoundId> {
    const { shelf } = this.parts;
    if (this.phase === 'playing' || !this.isUrgent) return shelf.atHand;
    return new Set([...shelf.atHand].filter((id) => shelf.holds(id)));
  }

  /**
   * The DJ itself looks only shortly before the turn of the next variation whether it can be had. When one of the files that
   * it opens with is gone for good, nobody has to wait for that. While the Mac is only away, it can still come.
   */
  private replaceLost() {
    const { state, atHand } = this;
    const { shelf, player } = this.parts;
    const { hand } = state.next;
    if (shelf.isAway || openingOf(state.pack, hand).every((id) => atHand.has(id))) return;
    const moment = momentAt(state, player.nowFrame());
    // One that is written already can be played, and the arrows are about that one.
    if (nextVariation(state, moment.beat) !== state.next) return;
    if (!canBrowse(state, 1, { ready: shelf.ready, atHand }, moment)) return;
    this.tap({ type: 'browse', step: 1 });
    this.standIn = this.state.next.hand;
  }

  private nowS(): number {
    return this.parts.player.nowFrame() / SAMPLE_RATE;
  }
  private beatAt(timeS: number): Beat {
    return beatOf(this.state.tempo, timeS * SAMPLE_RATE);
  }
  private timeOf(beat: Beat): number {
    return frameOf(this.state.tempo, beat) / SAMPLE_RATE;
  }

  private step(happening: Happening, ready = this.parts.shelf.ready) {
    if (this.phase === 'over') return;
    const { player, shelf } = this.parts;
    const nowFrame = player.nowFrame();
    const { atHand } = this;
    const [state, score] = stepJam(this.state, { ...happening, nowFrame, ready, atHand });
    this.state = state;
    if (score) {
      this.phase = 'playing';
      player.play(score);
    }
    if (this.phase === 'playing') {
      const waited = nowFrame - (this.lookedFrame ?? nowFrame);
      this.longestWaitFrames = Math.max(this.longestWaitFrames, waited);
      this.lookedFrame = nowFrame;
      this.note(nowFrame);
    }
    shelf.tend({
      keeps: keepsOf(state, nowFrame),
      wants: this.phase === 'waiting' ? [] : wantsOf(state, nowFrame),
      played: state.clips.map(({ sound }) => sound),
    });
  }

  /** Writes down with each new phrase what was heard. */
  private note(nowFrame: number) {
    const { chapters, tempo } = this.state;
    const beat = beatOf(tempo, nowFrame);
    const phrase = chapters.flatMap(({ phrases }) => phrases).findLast(({ from }) => from <= beat);
    if (!phrase || phrase.from === this.notedAt) return;
    this.notedAt = phrase.from;
    this.parts.nights.keep(nightOf(this.state, nowFrame));
  }

  /**
   * On the next beat. It ends by itself on the first bar line after 16 beats, or where the tempo changes. A tap cannot
   * bring another tempo sooner than that: there are 2 bars of notice, and 2 bars between the two.
   */
  private startBuild() {
    const { tempo } = this.state;
    const nowS = this.nowS();
    if (this.build && nowS < this.timeOf(this.build.end)) return;
    const from = Math.ceil(this.beatAt(nowS + EFFECT_LEAD_S));
    const end = Math.min(barAfter(from + BUILD_BEATS), changeAfter(this.state, from));
    const beatTimesS = Array.from({ length: BUILD_BEATS + 1 }, (_, i) => this.timeOf(from + i));
    const { room } = tempo.findLast(({ beat }) => beat <= from) ?? tempo[0]!;
    const plan = buildPlan(beatTimesS, this.timeOf(end), ROOMS[room].feel);
    this.build = { from, end, released: false };
    this.parts.mixer.run({ type: 'startBuild', build: plan });
  }

  private releaseBuild() {
    if (!this.build || this.build.released) return;
    this.build = { ...this.build, released: true };
    // A quick tap still gives a roll up to the first bar line after its start.
    const earliestS = Math.max(this.nowS(), this.timeOf(this.build.from)) + EFFECT_LEAD_S;
    const bar = barAfter(this.beatAt(earliestS));
    if (bar < this.build.end) this.endBuildAt(bar);
  }

  private endBuildAt(beat: Beat) {
    this.build = { ...this.build!, end: beat };
    this.parts.mixer.run({ type: 'endBuild', atS: this.timeOf(beat) });
  }
}

/** The first bar line at or after a beat. */
const barAfter = (beat: Beat) => Math.ceil(beat / BAR_BEATS - 1e-6) * BAR_BEATS;

/** Where the tempo changes next. */
const changeAfter = ({ tempo }: JamState, beat: Beat): Beat =>
  tempo.find((stretch) => stretch.beat > beat)?.beat ?? Infinity;
