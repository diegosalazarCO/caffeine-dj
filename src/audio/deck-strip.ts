import { rollJumps, ROLL_FADE_S } from '../core/dsp/roll.ts';
import { dbToGain } from '../core/lib/decibels.ts';
import { KILL_DB, NEUTRAL, type Lane, type Lanes } from '../core/plan.ts';
import { createBrake, createFlanger, createRepeats, createRoll } from './effects.ts';
import { createHighPass, highPassHz } from './filters.ts';
import { createIsolator } from './isolator.ts';
import { follow, laneKnots, settle, unfollow, waitKnots, type Knot } from './params.ts';

type SmoothLane = Exclude<Lane, 'roll'>;

/** A strip that waits for its track: closed fader, everything else out of the way. */
const WAITING: Readonly<Record<Lane, number>> = { ...NEUTRAL, fader: 0 };

/**
 * How long the echo takes to a new pace. A mix can begin while a touch still echoes, and a drummer's beats are not all as
 * long, so a jump would click. This is over before a new echo's first repeat. It is a straight line because
 * `setTargetAtTime` stops short of such a value: in 32 bits its last steps round to nothing, and then it jumps.
 */
const ECHO_RETIME_S = 0.1;

const same = (value: number) => value;
const bandGain = (db: number) => (db <= KILL_DB ? 0 : dbToGain(db));

/** The conductor's controls for one deck, from trim to fader. */
export class DeckStrip {
  readonly input: AudioNode;
  readonly output: AudioNode;
  private readonly trim: AudioParam;
  private readonly rollBackS: AudioParam;
  private readonly echoEveryS: AudioParam;
  /** What `echoEveryS` will be once everything scheduled so far has been played. */
  private echoS: number;
  private readonly lanes: ReadonlyMap<SmoothLane, [AudioParam, (value: number) => number]>;
  /** Where each lane is once everything scheduled so far has been played, and when it gets there. */
  private settled = { ...WAITING };
  private settledAtS: Partial<Record<Lane, number>> = {};

  /** Needs `loadWorklets` first. */
  constructor(ctx: BaseAudioContext) {
    const trim = new GainNode(ctx);
    const roll = createRoll(ctx);
    const brake = createBrake(ctx);
    const isolator = createIsolator(ctx);
    const highPass = createHighPass(ctx);
    const flanger = createFlanger(ctx);
    const fader = new GainNode(ctx, { gain: WAITING.fader });
    trim.connect(roll.node).connect(brake.node).connect(isolator.input);
    isolator.output.connect(highPass).connect(flanger.node).connect(fader);

    // The repeats go round the fader, so that they ring on when the track is gone.
    const output = new GainNode(ctx);
    const repeats = createRepeats(ctx);
    const sendOf = (band: AudioNode): AudioParam => {
      const send = new GainNode(ctx, { gain: WAITING.lowEcho });
      band.connect(send).connect(repeats.node);
      return send.gain;
    };
    const repeatsOut = new GainNode(ctx);
    fader.connect(output);
    repeats.node.connect(repeatsOut).connect(output);

    this.input = trim;
    this.output = output;
    this.trim = trim.gain;
    this.rollBackS = roll.backS;
    this.echoEveryS = repeats.everyS;
    this.echoS = repeats.everyS.value;
    this.lanes = new Map([
      ['fader', [fader.gain, same]],
      ['low', [isolator.low, bandGain]],
      ['mid', [isolator.mid, bandGain]],
      ['high', [isolator.high, bandGain]],
      ['hpf', [highPass.frequency, highPassHz]],
      ['flDepth', [flanger.wet, same]],
      ['flFb', [flanger.feedback, same]],
      ['brake', [brake.amount, same]],
      ['lowEcho', [sendOf(isolator.bands.low), same]],
      ['midEcho', [sendOf(isolator.bands.mid), same]],
      ['highEcho', [sendOf(isolator.bands.high), same]],
      ['echoFb', [repeats.feedback, same]],
      ['echoOut', [repeatsOut.gain, same]],
    ]);
  }

  /**
   * Schedules this deck's side of a transition, or a touch. Call it before that starts. The echo repeats every
   * `echoS` seconds. Returns how to take it back. That works until 5 ms before it starts, and only for the last one that
   * is still scheduled.
   */
  follow(lanes: Lanes, beatTimesS: readonly number[], echoS?: number): () => void {
    const { settled, settledAtS, echoS: echoBeforeS } = this;
    const undo: (() => void)[] = [];
    [this.settled, this.settledAtS] = [{ ...settled }, { ...settledAtS }];
    if (echoS && lanes.echoFb) {
      const startS = beatTimesS[0]!;
      follow(this.echoEveryS, [
        [startS, this.echoS],
        [startS + ECHO_RETIME_S, echoS],
      ]);
      this.echoS = echoS;
      undo.push(() => this.echoEveryS.cancelScheduledValues(startS));
    }
    for (const [lane, [param, toParam]] of this.lanes) {
      const points = lanes[lane];
      if (!points?.length) continue;
      const freeAtS = this.settledAtS[lane] ?? 0;
      const drawn = laneKnots(points, beatTimesS, this.settled[lane]);
      // A mix or a goodbye may begin where a touch ends, and until then the touch still moves this lane.
      const knots = waitKnots(drawn, freeAtS).map(([atS, value]): Knot => [atS, toParam(value)]);
      follow(param, knots);
      undo.push(() => unfollow(param, knots, settledAtS[lane]));
      this.settled[lane] = points.at(-1)![1];
      this.settledAtS[lane] = knots.at(-1)![0];
    }
    const jumps = rollJumps(lanes.roll ?? [], beatTimesS, beatTimesS.at(-1)!);
    for (const { atS, backS } of jumps) {
      const jumpS = atS - ROLL_FADE_S;
      const endedAtS = this.settledAtS.roll;
      this.rollBackS.setValueAtTime(backS, jumpS);
      this.settledAtS.roll = jumpS;
      undo.push(() => {
        this.rollBackS.cancelScheduledValues(jumpS);
        // The roll before it ended here, and its last jump went with it.
        if (endedAtS === jumpS) this.rollBackS.setValueAtTime(0, jumpS);
      });
    }

    return () => {
      for (const each of undo.toReversed()) each();
      [this.settled, this.settledAtS, this.echoS] = [settled, settledAtS, echoBeforeS];
    };
  }

  /** Gets the strip ready for the deck's next track. Only for a deck that is silent. */
  reset(trimDb: number, nowS: number): void {
    const set = (param: AudioParam, value: number) => {
      param.cancelScheduledValues(0);
      param.setValueAtTime(value, nowS);
    };
    set(this.trim, dbToGain(trimDb));
    set(this.rollBackS, 0);
    for (const [lane, [param, toParam]] of this.lanes) set(param, toParam(WAITING[lane]));
    this.settled = { ...WAITING };
    this.settledAtS = {};
  }

  /** Silent from `silentAtS` until the next reset. */
  fadeOut(nowS: number, silentAtS: number): void {
    settle(this.trim, 0, nowS, silentAtS);
  }
}
