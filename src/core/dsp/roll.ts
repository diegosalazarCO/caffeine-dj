import { valueAtIndex } from '../lib/series.ts';
import type { Point } from '../plan.ts';

/** Longest slice that can repeat. A beat at 30 BPM. */
const MAX_BACK_S = 2;
/** Length of the crossfade at every jump. Begin it this much early, so that it ends on the beat. */
export const ROLL_FADE_S = 0.005;

/**
 * Beat repeat. It remembers the last seconds that came out of it, and plays from `backS` seconds ago
 * instead of now. Because it hears its own repeats, going back one slice again and again repeats that
 * slice for ever. At 0 the sound passes through untouched.
 */
export class Roll {
  private readonly sampleRate: number;
  private readonly fadeFrames: number;
  /** A power of two less one, so that an index wraps with a bit mask. */
  private readonly mask: number;
  private readonly heard: Float32Array[] = [];
  private frame = 0;
  private back = 0;
  private leaving = 0;
  private fadeLeft = 0;

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
    this.fadeFrames = Math.round(ROLL_FADE_S * sampleRate);
    this.mask = 2 ** Math.ceil(Math.log2((MAX_BACK_S + ROLL_FADE_S) * sampleRate)) - 1;
  }

  /** `backS` holds one value per frame, or a single one, the way an AudioParam arrives. */
  process(
    input: readonly Float32Array[],
    output: readonly Float32Array[],
    backS: Float32Array,
  ): void {
    const { heard, mask, sampleRate, fadeFrames } = this;
    while (heard.length < output.length) heard.push(new Float32Array(mask + 1));
    const frames = output[0]?.length ?? 0;

    for (let i = 0; i < frames; i++) {
      const wanted = Math.min(mask, Math.round(backS[backS.length > 1 ? i : 0]! * sampleRate));
      if (wanted !== this.back && this.fadeLeft === 0) {
        this.leaving = this.back;
        this.back = wanted;
        this.fadeLeft = fadeFrames;
      }
      const arrived = 0.5 + 0.5 * Math.cos((Math.PI * this.fadeLeft) / fadeFrames);
      for (let c = 0; c < output.length; c++) {
        const line = heard[c]!;
        const now = input[c]?.[i] ?? 0;
        const from = (back: number) => (back === 0 ? now : line[(this.frame - back) & mask]!);
        const x =
          this.fadeLeft === 0
            ? from(this.back)
            : from(this.back) * arrived + from(this.leaving) * (1 - arrived);
        line[this.frame & mask] = x;
        output[c]![i] = x;
      }
      if (this.fadeLeft > 0) this.fadeLeft--;
      this.frame++;
    }
  }
}

/** From this moment on the roll plays `backS` seconds behind. */
export interface RollJump {
  readonly atS: number;
  readonly backS: number;
}

/**
 * Turns a `roll` lane into the jumps that `Roll` has to make. The slice that starts with the first
 * point is played, then repeated, and a shorter length repeats the start of the same slice. Within one
 * length the repeats are evenly spaced, whatever the drummer did: a machine takes over here.
 */
export function rollJumps(
  points: readonly Point[],
  beatTimesS: readonly number[],
  endS: number,
): RollJump[] {
  const jumps: RollJump[] = [];
  /** Where the slice started to play, the first time and every time since. */
  const starts: number[] = [];
  const jump = (atS: number, backS: number) => {
    if (Math.abs(backS - (jumps.at(-1)?.backS ?? 0)) > 1e-6) jumps.push({ atS, backS });
  };

  for (const [i, [beat, length]] of points.entries()) {
    const startS = valueAtIndex(beatTimesS, beat);
    if (length === 0) {
      jump(startS, 0);
      starts.length = 0;
      continue;
    }
    const next = points[i + 1];
    const lastBeat = next?.[0] ?? beatTimesS.length - 1;
    const sliceS =
      ((valueAtIndex(beatTimesS, lastBeat) - startS) * length) / Math.max(length, lastBeat - beat);
    const untilS = next ? valueAtIndex(beatTimesS, lastBeat) : endS;
    for (let n = 0; startS + n * sliceS < untilS - 1e-6; n++) {
      const lineS = startS + n * sliceS;
      const slice = starts.findLast((atS) => atS + sliceS <= lineS + 1e-6);
      if (slice !== undefined) jump(lineS, lineS - slice);
      starts.push(lineS);
    }
  }
  if (jumps.at(-1)?.backS) jump(endS, 0);
  return jumps;
}
