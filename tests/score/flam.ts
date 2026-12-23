// Whether two drummers play together, heard in the sound itself and not in what the analyser says about it.
import type { Mix } from '../../src/core/plan.ts';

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

/**
 * How late the second song is against the first, up to half a beat, where their strokes agree best, and how well they agree
 * there, from 0 to 1. Without drums in one of them the number is small and the lateness means nothing.
 */
export function flamOf(
  decks: readonly [Float32Array, Float32Array],
  rate: number,
  { startS, endS, beatTimesS }: Mix,
): { ms: number; peak: number } | null {
  const [a, b] = decks.map((samples) => attacks(samples, rate, startS, endS)) as [
    Float64Array,
    Float64Array,
  ];
  const norm = Math.sqrt(a.reduce((s, x) => s + x * x, 0) * b.reduce((s, x) => s + x * x, 0));
  if (!norm) return null;
  const beatS = (endS - startS) / (beatTimesS.length - 1);
  const reach = Math.round(beatS / 2 / HOP_S);
  let best = { ms: 0, peak: -1 };
  for (let lag = -reach; lag <= reach; lag++) {
    let sum = 0;
    for (let i = Math.max(0, -lag); i < Math.min(a.length, a.length - lag); i++)
      sum += a[i]! * b[i + lag]!;
    const peak = sum / norm;
    if (peak > best.peak) best = { ms: lag * HOP_S * 1000, peak };
  }
  return { ms: Math.round(best.ms), peak: Math.round(best.peak * 100) / 100 };
}
