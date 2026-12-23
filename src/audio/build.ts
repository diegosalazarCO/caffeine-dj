import type { BuildPlan } from '../core/conductor/state.ts';
import { rollJumps, ROLL_FADE_S } from '../core/dsp/roll.ts';
import { HPF_OFF_HZ } from '../core/plan.ts';
import { createRoll } from './effects.ts';
import { createHighPass, highPassHz, PARKED_HZ } from './filters.ts';
import { cutKnots, follow, laneKnots, STEP_S, type Knot } from './params.ts';

/** The Build button: the whole mix caught in a roll that tightens and loses its bass, then let go. */
export class Build {
  readonly input: AudioNode;
  readonly output: AudioNode;
  private readonly rollBackS: AudioParam;
  private readonly highPass: AudioParam;
  private rise: Knot[] = [];

  /** Needs `loadWorklets` first. */
  constructor(ctx: BaseAudioContext) {
    const roll = createRoll(ctx);
    const highPass = createHighPass(ctx);
    roll.node.connect(highPass);
    this.input = roll.node;
    this.output = highPass;
    this.rollBackS = roll.backS;
    this.highPass = highPass.frequency;
  }

  start({ endS, beatTimesS, lanes }: BuildPlan): void {
    for (const { atS, backS } of rollJumps(lanes.roll ?? [], beatTimesS, endS))
      this.rollBackS.setValueAtTime(backS, atS - ROLL_FADE_S);
    const rise = laneKnots(lanes.hpf ?? [], beatTimesS, HPF_OFF_HZ);
    this.rise = cutKnots(
      rise.map(([atS, hz]) => [atS, highPassHz(hz)]),
      endS,
      PARKED_HZ,
    );
    follow(this.highPass, this.rise);
  }

  /** Ends the build earlier than planned. */
  end(atS: number): void {
    this.rollBackS.cancelScheduledValues(atS - ROLL_FADE_S);
    this.rollBackS.setValueAtTime(0, atS - ROLL_FADE_S);
    this.rise = cutKnots(this.rise, atS, PARKED_HZ);
    this.highPass.cancelScheduledValues(atS - STEP_S);
    for (const [knotS, hz] of this.rise.slice(-2)) this.highPass.linearRampToValueAtTime(hz, knotS);
  }
}
