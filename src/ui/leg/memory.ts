// Remembers for a while how much there was of something, so that a sound can be seen running down the leg.
import { asShare, partWay } from '../../core/lib/share.ts';

/** A value is remembered for each of these steps. They are counted in time, as screens are not equally fast. */
export const STEP_S = 1 / 60;

/** Remembers several values side by side, each known by its number from 0 on. */
export class Memory {
  private readonly count: number;
  private readonly steps: number;
  private readonly values: Float32Array;
  /** The step that was written last, and how long ago that was. */
  private head = 0;
  private sinceS = 0;

  constructor(count: number, steps: number) {
    [this.count, this.steps] = [count, steps];
    this.values = new Float32Array(count * steps);
  }

  /** As if a value had always been like this. */
  fill(which: number, value: number): void {
    this.values.fill(value, which * this.steps, (which + 1) * this.steps);
  }

  /** `dtS` has passed, in which all values went evenly from `before` to `now`. On a slow screen that is several steps. */
  pass(before: ArrayLike<number>, now: ArrayLike<number>, dtS: number): void {
    const { count, steps, values, sinceS: fromS } = this;
    this.sinceS += dtS;
    for (let atS = STEP_S; this.sinceS >= STEP_S; atS += STEP_S) {
      this.sinceS -= STEP_S;
      this.head = (this.head + 1) % steps;
      const share = asShare((atS - fromS) / dtS);
      for (let which = 0; which < count; which++)
        values[which * steps + this.head] = partWay(before[which]!, now[which]!, share);
    }
  }

  /** What a value was, so many seconds ago. */
  ago(which: number, seconds: number): number {
    const back = Math.min(this.steps - 2, Math.max(0, (seconds - this.sinceS) / STEP_S));
    const whole = Math.floor(back);
    return partWay(this.at(which, whole), this.at(which, whole + 1), back - whole);
  }

  /** Goes on with what another one of the same size remembers. */
  follow(other: Memory): void {
    this.values.set(other.values);
    [this.head, this.sinceS] = [other.head, other.sinceS];
  }

  private at(which: number, stepsAgo: number): number {
    const { head, steps, values } = this;
    return values[which * steps + ((head - stepsAgo + steps) % steps)]!;
  }
}
