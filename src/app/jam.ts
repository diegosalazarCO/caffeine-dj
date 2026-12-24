import { PAD_HOME_S } from '../core/conductor.ts';
import { buildPlan } from '../core/conductor/build.ts';
import { EFFECT_LEAD_S } from '../core/conductor/state.ts';
import { openingOf } from '../core/jam/hand.ts';
import {
  keepsOf,
  newJam,
  nightOf,
  stepJam,
  wantsOf,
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
import type { Mixer } from '../core/ports.ts';
import {
  describeBeforeStart,
  describeJam,
  describeJamMoment,
  stylesHeard,
  type JamMoment,
} from './describe-jam.ts';
import type { JamReport, JamView } from './jam-view.ts';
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
  /** Math.random. */
  readonly random: () => number;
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
  /** Where the listener wants to begin, and where the evening does begin. */
  private pickedStyle: StyleId | null = null;
  private firstStyle: StyleId | null = null;
  /** A song fades out already, so the opening that is held has to do. */
  private isUrgent = false;
  /** What the choice of the opening was made of. */
  private plannedFrom: readonly unknown[] = [];
  private build: RunningBuild | null = null;
  /** When the DJ looked last, and the longest it ever had to wait for that. */
  private lookedFrame: number | null = null;
  private longestWaitFrames = 0;
  /** The phrase in which the night book was written last. */
  private notedAt: Beat | null = null;

  constructor(parts: JamParts) {
    this.parts = parts;
    const { pack, nights, random } = parts;
    this.state = newJam({ pack, seed: Math.floor(random() * 2 ** 32), nights: nights.past() });
    this.tick();
  }

  get picked(): StyleId | null {
    return this.pickedStyle;
  }

  /**
   * Chooses the first loops anew. Null: the DJ's own choice. When it is urgent, the loops that are held come first, and
   * then this style.
   */
  pick(style: StyleId | null) {
    this.pickedStyle = style;
    if (!this.isUrgent) this.firstStyle = style;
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
    if (!this.step({ type: 'start', style: this.firstStyle, atFrame })) return false;
    const { picked } = this;
    if (picked && picked !== this.firstStyle) this.tap({ type: 'style', style: picked });
    return true;
  }

  tick() {
    if (this.phase === 'playing') this.step({ type: 'tick' });
    else if (this.phase !== 'over') this.plan();
  }

  tap(tap: Tap) {
    if (this.phase === 'playing') this.step({ type: 'tap', tap });
  }

  /** Back to waiting, with nothing decoded. */
  callOff() {
    this.phase = 'waiting';
    this.isUrgent = false;
    this.firstStyle = this.picked;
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
    const { player, shelf, pack } = this.parts;
    const longestWaitS = this.longestWaitFrames / SAMPLE_RATE;
    const report: JamReport = { ...player.report, longestWaitS };
    if (this.phase !== 'playing') return describeBeforeStart(pack, this.picked, report);
    const { ready, atHand } = shelf;
    return describeJam(this.state, { ready, atHand, report }, player.nowFrame());
  }

  /** Cheaper than `moment`, for every frame of the screen. */
  styles() {
    return stylesHeard(this.state, this.parts.player.nowFrame());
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

  /** With nothing decoded the DJ cannot start, but it chooses what it would start with. */
  private plan() {
    const { shelf } = this.parts;
    const { atHand } = shelf;
    const plannedFrom = [atHand, this.firstStyle];
    if (plannedFrom.some((each, i) => each !== this.plannedFrom[i])) {
      this.plannedFrom = plannedFrom;
      const start = { type: 'start', style: this.firstStyle, atFrame: 0 } as const;
      const nowFrame = this.parts.player.nowFrame();
      [this.state] = stepJam(this.state, { ...start, nowFrame, ready: NOTHING, atHand });
    }
    this.tend([]);
  }

  /** Whether it plays now. */
  private step(happening: Happening): boolean {
    const { player, shelf } = this.parts;
    const nowFrame = player.nowFrame();
    const { ready, atHand } = shelf;
    const [state, score] = stepJam(this.state, { ...happening, nowFrame, ready, atHand });
    this.state = state;
    if (score) {
      this.phase = 'playing';
      player.play(score);
    }
    if (this.phase !== 'playing') return false;
    const waited = nowFrame - (this.lookedFrame ?? nowFrame);
    this.longestWaitFrames = Math.max(this.longestWaitFrames, waited);
    this.lookedFrame = nowFrame;
    this.fitBuild();
    this.note(nowFrame);
    this.tend(state.clips.map(({ sound }) => sound));
    return true;
  }

  private tend(played: readonly SoundId[]) {
    const { player, shelf } = this.parts;
    const nowFrame = player.nowFrame();
    const keeps = keepsOf(this.state, nowFrame);
    const wants = this.phase === 'waiting' ? [] : wantsOf(this.state, nowFrame);
    shelf.tend({ keeps, wants, played });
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

  /** On the next beat. It ends by itself on the first bar line after 16 beats, or where the tempo changes. */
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

  /** The roll is timed for the beats that were planned when it began. After a tap on a style they can be others. */
  private fitBuild() {
    if (!this.build) return;
    const change = changeAfter(this.state, this.build.from);
    if (change < this.build.end) this.endBuildAt(change);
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
