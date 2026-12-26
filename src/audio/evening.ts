import {
  BAR_BEATS,
  liesOver,
  ROOMS,
  SAMPLE_RATE,
  type Layer,
  type Room,
  type Sound,
  type SoundId,
} from '../core/jam/loops.ts';
import { frameOf, type Clip, type Gesture, type Score } from '../core/jam/score.ts';
import { isSame } from '../core/lib/same.ts';
import type { Lanes } from '../core/plan.ts';
import { touchOf } from '../core/touches.ts';
import { clockReaches } from './clock.ts';
import type { DeckStrip } from './deck-strip.ts';
import type { Pad } from './pad.ts';
import {
  EDGE_FRAMES,
  goneFor,
  mayFinish,
  nameOf,
  strandsOf,
  type StrandPlan,
} from './strand-plan.ts';
import { LEAD_FRAMES, Strand } from './strand.ts';

/** A sound that is decoded, or on its way there. */
export interface Held {
  readonly sound: Sound;
  buffer: AudioBuffer | null;
  loaded: Promise<void>;
}

/** What the strip is told: a gesture, or that the echo has to be gone. */
interface Move {
  readonly lanes: Lanes;
  readonly beatTimesS: readonly number[];
  /** That of the room in which it begins, also for what rings on into the next one. */
  readonly echoS: number;
}

/** A move that has not begun, so that it can still be taken back. */
interface Pending {
  readonly move: Move;
  readonly takeBack: () => void;
}

/** The fader of the strip opens before anything can sound. */
const OPEN_S = 0.01;

/** What can ring in the echo when the band leaves. A kick or a bass there would run against the song that takes over. */
const RINGING: ReadonlySet<Layer> = new Set<Layer>(['band', 'riff', 'voice']);
const LEAVE_S = 3;
/**
 * The band fades over the first repeat of the echo, all of which goes into the echo. The repeats are gone after 2.5 s, so
 * that the echo of every room has run empty after 3: whatever is left in it would be heard at the start of the next evening.
 */
const LEAVING: Lanes = {
  ...touchOf('throw', { beatsPerBar: BAR_BEATS, feel: 'straight' }).lanes,
  fader: [
    [0, 1, 'step'],
    [1, 0, 'linear'],
  ],
  echoFb: [
    [0, 0.45, 'step'],
    [3, 0, 'step'],
  ],
  echoOut: [
    [2, 1, 'step'],
    [3, 0, 'linear'],
  ],
};
/** When its four beats are. */
const leavingTimesS = (lineS: number, echoS: number) =>
  [0, echoS, 2, 2.5].map((afterS) => lineS + afterS);

/**
 * Between two rooms that do not share their echo, the repeats of the old one would run against the new beat. So they are
 * gone on its first beat, and the echo is heard again once it has run empty.
 */
const HUSH: Lanes = {
  echoFb: [[1, 0, 'step']],
  echoOut: [
    [0, 1, 'step'],
    [1, 0, 'linear'],
    [2, 1, 'step'],
  ],
};
const HUSH_S = 0.03;
/** When its three beats are. The last one gives the echo a tenth more time than it needs. */
const hushTimesS = (lineS: number, echoS: number) => [lineS - HUSH_S, lineS, lineS + 1.1 * echoS];

/** Before the first stretch it is that of the first. */
const roomAt = (tempo: Score['tempo'], frame: number): Room =>
  ROOMS[(tempo.findLast((stretch) => stretch.frame <= frame) ?? tempo[0]!).room];

/** All that is heard from the first score until the band leaves, through one strip. */
export class Evening {
  readonly strip: DeckStrip;
  private readonly pad: Pick<Pad, 'setBeat'>;
  private readonly ctx: BaseAudioContext;
  private strands: Strand[] = [];
  /** Clips of the last score whose sound was not there. */
  private missing: ReadonlySet<string> = new Set();
  /** In the order of time, as a strip only takes back the last one. */
  private pending: readonly Pending[] = [];
  /** That of the last score. */
  private tempo: Score['tempo'] = [];
  /** From which frame on the pad echoes in time with which room. */
  private readonly paces = new Map<number, Room>();

  /** The strip has to be connected and silent. */
  constructor(ctx: BaseAudioContext, strip: DeckStrip, pad: Pick<Pad, 'setBeat'>) {
    const { currentTime } = ctx;
    this.ctx = ctx;
    this.strip = strip;
    this.pad = pad;
    strip.reset(0, currentTime);
    strip.follow({ fader: [[0, 1, 'step']] }, [currentTime + OPEN_S]);
  }

  /** Returns how many sounds could not begin in time. */
  play(score: Score, held: ReadonlyMap<SoundId, Held>, nowFrame: number): number {
    const lineFrame = frameOf(score.tempo, score.from);
    const plans = strandsOf(score, (id) =>
      held.get(id)?.buffer ? held.get(id)!.sound : undefined,
    );
    const known = new Map(plans.map((plan) => [plan, this.find(plan, lineFrame, nowFrame)]));
    const fresh = plans.filter((plan) => !known.get(plan));
    const going = new Set(known.values());

    for (const [{ endFrame }, strand] of known) strand?.endAt(endFrame, nowFrame);
    const voice = fresh.find(({ layer }) => layer === 'voice');
    for (const strand of this.strands) {
      if (going.has(strand)) continue;
      this.cut(strand, lineFrame, nowFrame);
      // A riff plays up to its line, and the last word of a voice that is over even longer.
      const { plan, endFrame } = strand;
      // Its end can have moved since it was planned.
      const isInTheWay = voice && liesOver(plan.layer) && !mayFinish({ ...plan, endFrame }, voice);
      if (isInTheWay && endFrame > goneFor(voice)) strand.endAt(goneFor(voice), nowFrame);
    }
    const started = fresh.map((plan) => this.start(plan, held.get(plan.sound)!.buffer!, nowFrame));
    this.strands = [
      ...this.strands.filter((strand) => going.has(strand) || !strand.isOver(nowFrame)),
      ...started,
    ];
    this.tempo = score.tempo;
    this.gesture(score, nowFrame);
    this.keepPace(score, nowFrame);
    return started.filter(({ isLate }) => isLate).length + this.countMissing(score.clips, held);
  }

  /** Stops a sound within 30 ms, or keeps it from ever starting. */
  drop(id: SoundId, nowFrame: number): void {
    for (const strand of this.strands) if (strand.plan.sound === id) strand.stop(nowFrame);
  }

  /** Another band is heard from this frame on. */
  giveWay(lineFrame: number, nowFrame: number): void {
    for (const strand of this.strands) this.cut(strand, lineFrame, nowFrame);
  }

  /** Resolves when it has been silent for a moment. */
  async leave(atFrame: number, nowFrame: number): Promise<void> {
    const lineFrame = Math.max(atFrame, nowFrame + LEAD_FRAMES + EDGE_FRAMES.voice);
    const { echoS } = roomAt(this.tempo, lineFrame);
    const goneFrame = lineFrame + echoS * SAMPLE_RATE;
    for (const strand of this.strands) {
      const { layer, loop, lineFrame: beganFrame } = strand.plan;
      const rings = RINGING.has(layer) && beganFrame < lineFrame && strand.endFrame >= lineFrame;
      if (!rings) this.cut(strand, lineFrame, nowFrame);
      else strand.endAt(loop ? goneFrame : Math.min(goneFrame, strand.endFrame), nowFrame);
    }
    const lineS = lineFrame / SAMPLE_RATE;
    // A throw that was still to come would hold the sends back until it is over, and a hush up to this line would swallow
    // the first repeat, so the band would leave without echo.
    this.takeBack(({ beatTimesS: [startS] }) => startS! >= lineS - HUSH_S);
    this.strip.follow(LEAVING, leavingTimesS(lineS, echoS), echoS);
    await clockReaches(this.ctx, lineS + LEAVE_S);
  }

  /** The one that plays this already, or will. Not one that was told to leave and cannot be held back any more. */
  private find(plan: StrandPlan, lineFrame: number, nowFrame: number): Strand | undefined {
    return this.strands.find(
      (strand) =>
        strand.plan.name === plan.name &&
        // What lies ahead can move with the tempo.
        (plan.lineFrame <= lineFrame || strand.plan.lineFrame === plan.lineFrame) &&
        (strand.endFrame === plan.endFrame || strand.isFree(nowFrame)),
    );
  }

  /** What the next score does not have counts only up to its line. A voice that has come to its end may finish. */
  private cut(strand: Strand, lineFrame: number, nowFrame: number): void {
    const { plan, startFrame, endFrame } = strand;
    if (Math.min(endFrame, plan.bodyEndFrame) <= lineFrame) return;
    // Its pickup would be heard before the line, but nothing would come after it.
    const isUnheard = plan.lineFrame >= lineFrame && startFrame > nowFrame + LEAD_FRAMES;
    if (isUnheard) strand.cancel();
    else strand.endAt(lineFrame, nowFrame);
  }

  private start(plan: StrandPlan, buffer: AudioBuffer, nowFrame: number): Strand {
    return new Strand(this.strip.input, buffer, plan, nowFrame);
  }

  private countMissing(clips: readonly Clip[], held: ReadonlyMap<SoundId, Held>): number {
    const before = this.missing;
    this.missing = new Set(clips.filter(({ sound }) => !held.get(sound)?.buffer).map(nameOf));
    return [...this.missing].filter((name) => !before.has(name)).length;
  }

  /** What begins before the line of the score stays as it is. One that comes too late would jump, so it is left out. */
  private gesture({ from, tempo, gestures }: Score, nowFrame: number): void {
    const soonFrame = nowFrame + LEAD_FRAMES;
    // In seconds, or a gesture right on the line can lie before it by a rounding.
    const openS = Math.max(soonFrame, frameOf(tempo, from)) / SAMPLE_RATE;
    const isOpen = ({ beatTimesS: [startS] }: Move) => startS! >= openS;
    const wanted = [...gestures.map((gesture) => moveOf(gesture, tempo)), ...hushesIn(tempo)]
      .filter(isOpen)
      .toSorted((a, b) => a.beatTimesS[0]! - b.beatTimesS[0]!);
    this.pending = this.pending.filter(
      ({ move }) => move.beatTimesS[0]! * SAMPLE_RATE >= soonFrame,
    );
    const sent = this.pending.map(({ move }) => move).filter(isOpen);
    if (isSame(sent, wanted)) return;
    this.takeBack(isOpen);
    const told = wanted.map((move) => ({
      move,
      takeBack: this.strip.follow(move.lanes, move.beatTimesS, move.echoS),
    }));
    this.pending = [...this.pending, ...told];
  }

  /** All that begin from some time on. */
  private takeBack(isOff: (move: Move) => boolean): void {
    for (const { move, takeBack } of this.pending.toReversed()) if (isOff(move)) takeBack();
    this.pending = this.pending.filter(({ move }) => !isOff(move));
  }

  /** The echo of the pad follows the room. Each change takes back all later ones, so they are told again, in order. */
  private keepPace({ tempo }: Score, nowFrame: number): void {
    // Where it was told of a change that will not come, it has to be told again.
    const lines = new Set([...tempo.map(({ frame }) => frame), ...this.paces.keys()]);
    for (const frame of [...lines].sort((a, b) => a - b)) {
      const room = roomAt(tempo, frame);
      const isPast = frame < nowFrame && this.paces.size > 0;
      if (isPast || this.paces.get(frame) === room) continue;
      for (const told of this.paces.keys()) if (told > frame) this.paces.delete(told);
      this.paces.set(frame, room);
      this.pad.setBeat(room.beatFrames / SAMPLE_RATE, frame / SAMPLE_RATE);
    }
  }
}

function moveOf({ at, beats, lanes }: Gesture, tempo: Score['tempo']): Move {
  const frames = Array.from({ length: beats + 1 }, (_, i) => frameOf(tempo, at + i));
  const { echoS } = roomAt(tempo, frames[0]!);
  return { lanes, beatTimesS: frames.map((frame) => frame / SAMPLE_RATE), echoS };
}

/** One for each line on which the echo gets another time. */
function hushesIn(tempo: Score['tempo']): Move[] {
  return tempo.slice(1).flatMap(({ frame, room }, i) => {
    const { echoS } = ROOMS[tempo[i]!.room];
    if (ROOMS[room].echoS === echoS) return [];
    return [{ lanes: HUSH, beatTimesS: hushTimesS(frame / SAMPLE_RATE, echoS), echoS }];
  });
}
