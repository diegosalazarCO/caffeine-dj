import { mean } from './stats.ts';

/** How much a curve resembles itself after each number of steps: 1 at zero, about 0 where nothing repeats. */
export function autocorrelation(values: Float64Array, longest: number): Float64Array {
  const average = mean(values);
  const centred = values.map((value) => value - average);
  const out = new Float64Array(longest + 1);
  for (let lag = 0; lag <= longest && lag < centred.length; lag++) {
    let sum = 0;
    for (let i = lag; i < centred.length; i++) sum += centred[i]! * centred[i - lag]!;
    out[lag] = sum / (centred.length - lag);
  }
  const whole = out[0]!;
  return whole > 0 ? out.map((value) => value / whole) : out;
}

/** Average of the values up to `reach` away on either side, or of as many as there are. */
export function movingMean(values: Float64Array, reach: number): Float64Array {
  const out = new Float64Array(values.length);
  let sum = 0;
  let count = 0;
  for (let i = -reach; i < values.length; i++) {
    if (i + reach < values.length) {
      sum += values[i + reach]!;
      count++;
    }
    if (i - reach - 1 >= 0) {
      sum -= values[i - reach - 1]!;
      count--;
    }
    if (i >= 0) out[i] = sum / count;
  }
  return out;
}

/** Where the top really is, in steps from the highest of three neighbours: a parabola through them. */
export function peakOffset(before: number, highest: number, after: number): number {
  const bend = before - 2 * highest + after;
  return bend < 0 ? (0.5 * (before - after)) / bend : 0;
}

/** The highest peak in any of the channels. */
export const peakOf = (channels: readonly Float32Array[]): number =>
  channels.reduce(
    (most, channel) => channel.reduce((max, x) => Math.max(max, Math.abs(x)), most),
    0,
  );
