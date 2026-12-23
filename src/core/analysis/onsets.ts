// Where notes start: curves that rise with every attack, one value per frame.
import { movingMean } from '../lib/signal.ts';
import { quantile } from '../lib/stats.ts';
import { bandAt, BANDS, FRAMES_PER_S, type Hearing } from './hearing.ts';

/** Kicks and bass notes live below this. */
const LOW_HZ = 150;
/** The snap of a snare and the hiss of a cymbal live above this. */
const HIGH_HZ = 1500;

export interface Onsets {
  /** Every start of a sound. Each few seconds of the song weigh the same, however loud they are. */
  readonly all: Float64Array;
  /** The same for low sounds. */
  readonly low: Float64Array;
  /** How hard the low strokes are. 1 is a loud one of this song. */
  readonly kick: Float64Array;
  readonly snare: Float64Array;
}

export function findOnsets(heard: Hearing): Onsets {
  return {
    all: evenOut(rises(heard, BANDS)),
    low: evenOut(rises(heard, bandAt(LOW_HZ))),
    kick: strokes(heard, 0, bandAt(LOW_HZ)),
    snare: strokes(heard, bandAt(HIGH_HZ), BANDS),
  };
}

/**
 * How much louder the bands below `end` get (Böck and Widmer, "Maximum filter vibrato suppression for
 * onset detection", 2013). A sung vibrato only moves between neighbours, and counts for nothing.
 */
function rises({ frames, levels }: Hearing, end: number): Float64Array {
  // Frames overlap. Against the one before the previous, half of the samples are new.
  const lag = 2 * BANDS;
  const curve = new Float64Array(frames);
  for (let frame = 2; frame < frames; frame++) {
    const now = frame * BANDS;
    let sum = 0;
    for (let i = now; i < now + end; i++) {
      let before = levels[i - lag]!;
      if (i > now) before = Math.max(before, levels[i - lag - 1]!);
      if (i < now + BANDS - 1) before = Math.max(before, levels[i - lag + 1]!);
      sum += Math.max(0, levels[i]! - before);
    }
    curve[frame] = sum;
  }
  return curve;
}

/** Keeps what stands out from its surroundings, on one scale for quiet and loud parts. */
function evenOut(curve: Float64Array): Float64Array {
  const around = movingMean(curve, Math.round(0.4 * FRAMES_PER_S));
  const peaks = curve.map((value, i) => Math.max(0, value - around[i]!));
  const squares = peaks.map((value) => value * value);
  const power = movingMean(squares, Math.round(4 * FRAMES_PER_S));
  // Near silence stays small.
  const floor = 0.01 * power.reduce((a, b) => Math.max(a, b), 0) + 1e-9;
  return peaks.map((value, i) => value / Math.sqrt(power[i]! + floor));
}

function strokes({ frames, levels }: Hearing, from: number, to: number): Float64Array {
  const amplitude = new Float64Array(frames);
  for (let frame = 0; frame < frames; frame++) {
    let power = 0;
    for (let band = from; band < to; band++)
      power += Math.expm1(levels[frame * BANDS + band]!) ** 2;
    amplitude[frame] = Math.sqrt(power);
  }
  const rise = amplitude.map((now, i) => Math.max(0, now - (amplitude[i - 3] ?? now)));
  const loud = quantile(rise, 0.98);
  return loud > 0 ? rise.map((value) => value / loud) : rise;
}
