// The filter falls off like librosa's in 2019, which musicnn's training songs went through: it is down by half at
// 7.6 kHz. musicnn hears the difference. With a filter that kept everything up to 8 kHz, the score that changed
// most in a song changed by 0.02 to 0.07.
const CUTOFF = 0.9476; // of what the new rate could hold
const REACH = 56; // samples to each side

/** Reads `count` samples at the new rate, from sample `from` at the new rate. Silence outside the song. */
export type Resample = (samples: Float32Array, from: number, count: number) => Float32Array;

/** Goes to a lower rate, and works out only the stretch that is asked for: models hear a small part of a song. */
export function resampler(fromHz: number, toHz: number): Resample {
  const shared = greatestCommonDivisor(fromHz, toHz);
  // A new sample lies on an old one or at one of a few places between two. Each place has its own filter.
  const places = toHz / shared;
  const step = fromHz / shared;
  const filters = Array.from({ length: places }, (_, i) =>
    lowPass((CUTOFF * toHz) / fromHz, i / places),
  );

  return (samples, from, count) =>
    Float32Array.from({ length: count }, (_, i) => {
      const position = (from + i) * step;
      const before = Math.floor(position / places);
      const filter = filters[position - before * places]!;
      const first = before - REACH + 1;
      const end = Math.min(filter.length, samples.length - first);
      let sum = 0;
      for (let k = Math.max(0, -first); k < end; k++) sum += samples[first + k]! * filter[k]!;
      return sum;
    });
}

/** A sinc under a Blackman window, for a point that lies `offset` (0 to 1) after the middle sample. */
function lowPass(cutoff: number, offset: number): Float64Array {
  return Float64Array.from({ length: 2 * REACH }, (_, k) => {
    const x = k - REACH + 1 - offset;
    const turn = (Math.PI * x) / REACH;
    const window = 0.42 + 0.5 * Math.cos(turn) + 0.08 * Math.cos(2 * turn);
    const angle = Math.PI * cutoff * x;
    return cutoff * window * (angle === 0 ? 1 : Math.sin(angle) / angle);
  });
}

function greatestCommonDivisor(a: number, b: number): number {
  return b === 0 ? a : greatestCommonDivisor(b, a % b);
}
