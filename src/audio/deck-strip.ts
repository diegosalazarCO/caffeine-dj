import { rollJumps, ROLL_FADE_S } from '../core/dsp/roll.ts';
import { dbToGain } from '../core/lib/decibels.ts';
import { KILL_DB, NEUTRAL, type Lane, type Lanes } from '../core/plan.ts';
import { createBrake, createFlanger, createRepeats, createRoll } from './effects.ts';
import { createHighPass, highPassHz } from './filters.ts';
import { createIsolator } from './isolator.ts';
import { follow, laneKnots, settle } from './params.ts';

type SmoothLane = Exclude<Lane, 'roll'>;

/** A strip that waits for its track: closed fader, everything else out of the way. */
const WAITING: Readonly<Record<Lane, number>> = { ...NEUTRAL, fader: 0 };

const same = (value: number) => value;
const bandGain = (db: number) => (db <= KILL_DB ? 0 : dbToGain(db));

/** The conductor's controls for one deck, from trim to fader. */
export class DeckStrip {
  readonly input: AudioNode;
  readonly output: AudioNode;
  private readonly trim: AudioParam;
  private readonly rollBackS: AudioParam;
  private readonly echoEveryS: AudioParam;
  private readonly lanes: ReadonlyMap<SmoothLane, [AudioParam, (value: number) => number]>;
  /** Where each lane is once everything scheduled so far has been played. */
  private settled = { ...WAITING };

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
    fader.connect(output);
    repeats.node.connect(output);

    this.input = trim;
    this.output = output;
    this.trim = trim.gain;
    this.rollBackS = roll.backS;
    this.echoEveryS = repeats.everyS;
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
    ]);
  }

  /**
   * Schedules this deck's side of a transition, or a touch. Call it before that starts. The echo repeats every
   * `echoS` seconds.
   */
  follow(lanes: Lanes, beatTimesS: readonly number[], echoS?: number): void {
    // Whatever was in the echo before has died away long ago, so nobody hears the change.
    if (echoS && lanes.echoFb) this.echoEveryS.setValueAtTime(echoS, beatTimesS[0]!);
    for (const [lane, [param, toParam]] of this.lanes) {
      const points = lanes[lane] ?? [];
      const knots = laneKnots(points, beatTimesS, this.settled[lane]);
      follow(
        param,
        knots.map(([atS, value]) => [atS, toParam(value)]),
      );
      this.settled[lane] = points.at(-1)?.[1] ?? this.settled[lane];
    }
    for (const { atS, backS } of rollJumps(lanes.roll ?? [], beatTimesS, beatTimesS.at(-1)!))
      this.rollBackS.setValueAtTime(backS, atS - ROLL_FADE_S);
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
  }

  /** Silent from `silentAtS` until the next reset. */
  fadeOut(nowS: number, silentAtS: number): void {
    settle(this.trim, 0, nowS, silentAtS);
  }
}
