// Whether two drummers play together, heard in the sound itself and not in what the analyser says about it.
import { energyRise } from '../../scripts/grid-check.ts';
import { mean, roundTo } from '../../src/core/lib/stats.ts';
import type { Mix } from '../../src/core/plan.ts';

/** Strokes come some milliseconds early or late, and only pile up when they are blurred by as much. */
const BLUR_MS = 5;
/**
 * A stroke is meant to be on the beat when it is no further away than this part of one. A quarter of a beat away it is
 * a rhythm of its own, and two rhythms may interlock.
 */
const ON_BEAT = 0.2;
/** Of two places where strokes pile up the nearer one counts, unless the other pile is up to this share higher. */
const NEARER = 0.5;
/** Clear strokes pile up this many times as high as the average place, and in every other bar at the same place. */
const CLEAR = 3;
const SAME_PLACE_MS = 10;
const BAR = 4;

const RATE = 48_000;
const HOP_S = 0.002;
/** Strokes this far apart are one stroke for this purpose. */
const BLUR_HOPS = 3;

/** How suddenly the sound gets louder, 500 times a second. */
function attacks(samples: Float32Array, rate: number, fromS: number, toS: number): Float64Array {
  const hop = Math.round(HOP_S * rate);
  const [first, last] = [Math.round(fromS * rate), Math.round(toS * rate)];
  const count = Math.floor((last - first) / hop);
  const power = new Float64Array(count);
  for (let i = 0; i < count; i++)
    for (let j = first + i * hop; j < first + (i + 1) * hop; j++)
      power[i]! += (samples[j] ?? 0) ** 2;
  const mean = (from: number, to: number) => {
    let sum = 0;
    for (let i = Math.max(0, from); i < Math.min(count, to); i++) sum += power[i]!;
    return sum / (to - from) + 1e-7;
  };
  const rise = power.map((_, i) => Math.max(0, Math.log(mean(i, i + 5) / mean(i - 10, i))));
  const blurred = rise.map((_, i) => {
    let sum = 0;
    for (let k = -BLUR_HOPS; k <= BLUR_HOPS; k++) sum += rise[i + k] ?? 0;
    return sum;
  });
  const average = blurred.reduce((a, b) => a + b, 0) / count;
  return blurred.map((value) => value - average);
}

export interface Flam {
  /** How much later than the first song the second one has its strokes. Left out when one of them has no clear ones. */
  readonly ms?: number;
  /** How well all their attacks agree, from 0 to 1, up to a quarter of a beat apart. */
  readonly peak: number;
  /**
   * They agree better still about half a beat away. That is a grid on the wrong half of the beat, or only an off-beat
   * hi-hat against the kick of the other song: the sound alone does not tell.
   */
  readonly halfBeatPeak?: number;
}

/** How often and how hard something starts at every millisecond from half a beat before the beats to half a beat after. */
function pileUp(rise: Float64Array, beatsS: readonly number[], halfMs: number): Float64Array {
  return Float64Array.from({ length: 2 * halfMs + 1 }, (_, at) => {
    let sum = 0;
    for (const beatS of beatsS) {
      const ms = Math.round(1000 * beatS) - halfMs + at;
      for (let k = -BLUR_MS; k <= BLUR_MS; k++)
        sum += (BLUR_MS + 1 - Math.abs(k)) * (rise[ms + k] ?? 0);
    }
    return sum;
  });
}

/** How many milliseconds after the beats a song has its strokes, or null when it has no clear ones near them. */
function lateness(samples: Float32Array, beatsS: readonly number[]): number | null {
  const rise = energyRise(samples).map((louder) => Math.max(0, louder));
  const beatMs = (1000 * (beatsS.at(-1)! - beatsS[0]!)) / (beatsS.length - 1);
  const [halfMs, reachMs] = [Math.round(beatMs / 2), Math.round(ON_BEAT * beatMs)];
  const top = (pile: Float64Array) => {
    const heightAt = (ms: number) => pile[halfMs + ms]! * (1 - (NEARER * Math.abs(ms)) / reachMs);
    let best = 0;
    for (let ms = -reachMs; ms <= reachMs; ms++) if (heightAt(ms) > heightAt(best)) best = ms;
    return best;
  };
  const pile = pileUp(rise, beatsS, halfMs);
  const lateMs = top(pile);
  const [even, odd] = [0, 1].map((turn) =>
    top(
      pileUp(
        rise,
        beatsS.filter((_, i) => Math.floor(i / BAR) % 2 === turn),
        halfMs,
      ),
    ),
  );
  const isClear =
    pile[halfMs + lateMs]! >= CLEAR * mean(pile) && Math.abs(even! - odd!) <= SAME_PLACE_MS;
  return isClear ? lateMs : null;
}

/** `decks` has the sound of each at 48 kHz, from the start of the set. */
export function flamOf(
  decks: readonly [Float32Array, Float32Array],
  { startS, endS, beatTimesS }: Mix,
): Flam | null {
  const [a, b] = decks.map((samples) => attacks(samples, RATE, startS, endS)) as [
    Float64Array,
    Float64Array,
  ];
  const norm = Math.sqrt(a.reduce((s, x) => s + x * x, 0) * b.reduce((s, x) => s + x * x, 0));
  if (!norm) return null;
  const beatS = (endS - startS) / (beatTimesS.length - 1);
  const reach = Math.round(beatS / 2 / HOP_S);
  let [near, far] = [-1, -1];
  for (let lag = -reach; lag <= reach; lag++) {
    let sum = 0;
    for (let i = Math.max(0, -lag); i < Math.min(a.length, a.length - lag); i++)
      sum += a[i]! * b[i + lag]!;
    if (Math.abs(lag) > reach / 2) far = Math.max(far, sum / norm);
    else near = Math.max(near, sum / norm);
  }
  const [first, second] = decks.map((samples) => lateness(samples, beatTimesS.slice(0, -1)));
  return {
    ...(first != null && second != null && { ms: second - first }),
    peak: roundTo(near, 2),
    ...(far > near && { halfBeatPeak: roundTo(far, 2) }),
  };
}
