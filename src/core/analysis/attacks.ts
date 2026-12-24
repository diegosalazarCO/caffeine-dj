// The exact moment of an attack. A spectrum tells that a note starts, this tells when, to the millisecond.
import { lowPass } from '../dsp/tones.ts';
import { peakOffset } from '../lib/signal.ts';
import { mean } from '../lib/stats.ts';
import { ANALYSIS_RATE } from './hearing.ts';

/** One millisecond. */
const HOP = 22;
/** Values of a curve for each second. */
export const PER_S = ANALYSIS_RATE / HOP;
/** An attack is a rise in energy from the last 8 ms to the next. Soft notes need that long. */
const SIDE = 8;
/** Strokes come some milliseconds early or late, and only pile up when they are blurred by as much. */
const BLUR = 5;
/** The curve peaks this much before the beat, measured on steady synthesised songs. */
const EARLY_S = 0.001;
/** Below this there are kicks and basslines, and how much their attacks count beside all the others. */
const KICK_HZ = 120;
const KICK_SHARE = 0.7;

/** For every millisecond, how much louder it gets there. */
export function attackCurve(mono: Float32Array): Float32Array {
  const count = Math.floor(mono.length / HOP);
  // The change between neighbouring samples is mostly treble, where attacks are sharp and basslines
  // are not. The root keeps a loud stroke from hiding a soft one beside it.
  const levelUpTo = new Float64Array(count + 1);
  for (let i = 0; i < count; i++) {
    let energy = 0;
    for (let k = Math.max(1, i * HOP); k < (i + 1) * HOP; k++)
      energy += (mono[k]! - mono[k - 1]!) ** 2;
    levelUpTo[i + 1] = levelUpTo[i]! + energy ** 0.25;
  }
  return Float32Array.from({ length: count }, (_, i) => {
    const after = levelUpTo[Math.min(count, i + SIDE)]! - levelUpTo[i]!;
    const before = levelUpTo[i]! - levelUpTo[Math.max(0, i - SIDE)]!;
    return (after - before) / SIDE;
  });
}

/**
 * The strokes of the drums, sharp ones and deep ones together. Where the hats of a song play beside the beat, or pause,
 * its kicks still tell where the beat is.
 */
export function strokeCurve(mono: Float32Array, attacks: Float32Array): Float32Array {
  const [once, twice] = [lowPass(KICK_HZ, ANALYSIS_RATE), lowPass(KICK_HZ, ANALYSIS_RATE)];
  const kicks = attackCurve(mono.map((sample) => twice(once(sample))));
  const levelOf = (curve: Float32Array) =>
    Math.sqrt(curve.reduce((sum, rise) => sum + Math.max(0, rise) ** 2, 0) / curve.length) || 1;
  const [level, kickLevel] = [levelOf(attacks), levelOf(kicks) / KICK_SHARE];
  const strokes = attacks.map(
    (rise, i) => Math.max(0, rise) / level + Math.max(0, kicks[i]!) / kickLevel,
  );
  return strokes.map((_, i) => blurred(strokes, i));
}

/** Weighs the values around one, less the further away they are. */
function blurred(values: ArrayLike<number>, at: number): number {
  let sum = 0;
  for (let k = -BLUR; k <= BLUR; k++) sum += (BLUR + 1 - Math.abs(k)) * (values[at + k] ?? 0);
  return sum / (BLUR + 1) ** 2;
}

export interface Pile {
  /** Where the attacks pile up: seconds after the beats. */
  readonly offsetS: number;
  /** How far the pile stands out from its surroundings. */
  readonly height: number;
}

/**
 * Adds up the attacks around several beats, up to `reachS` away. What belongs to the pulse piles up,
 * and what does not is spread out. `weights` says how much each beat counts.
 */
export function pileUp(
  attacks: Float32Array,
  beatsS: readonly number[],
  weights: readonly number[],
  reachS: number,
): Pile {
  const reach = Math.round(reachS * PER_S);
  const side = reach + BLUR;
  const sums = new Float64Array(2 * side + 1);
  beatsS.forEach((beatS, beat) => {
    const from = Math.round(beatS * PER_S) - side;
    if (from < 0 || from + sums.length > attacks.length) return;
    for (let i = 0; i < sums.length; i++) sums[i] = sums[i]! + weights[beat]! * attacks[from + i]!;
  });
  const total = weights.reduce((a, b) => a + b, 0);
  const pile = Array.from({ length: 2 * reach + 1 }, (_, i) => blurred(sums, i + BLUR) / total);
  // Of two piles the nearer one counts, unless the other is clearly higher.
  const nearness = (i: number) => 1 - (0.3 * Math.abs(i - reach)) / reach;
  const top = pile.reduce(
    (best, value, i) => (value * nearness(i) > pile[best]! * nearness(best) ? i : best),
    reach,
  );
  if (pile[top]! <= 0) return { offsetS: 0, height: 0 };
  const between = peakOffset(pile[top - 1] ?? 0, pile[top]!, pile[top + 1] ?? 0);
  return {
    offsetS: (top + between - reach) / PER_S + EARLY_S,
    height: pile[top]! - mean(pile),
  };
}
