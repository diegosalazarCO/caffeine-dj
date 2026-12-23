import { describe, expect, it } from 'vitest';
import { Echo } from './echo.ts';

const RATE = 48_000;

/** What comes back of one click at sample 10. */
function repeats(everyS: (frame: number) => number, feedback: number, frames = 6000): Float32Array {
  const echo = new Echo(RATE, 2);
  const out = new Float32Array(frames);
  for (let at = 0; at < frames; at += 128) {
    const input = new Float32Array(128);
    if (at === 0) input[10] = 1;
    const every = Float32Array.from({ length: 128 }, (_, i) => everyS(at + i));
    echo.process([input], [out.subarray(at, at + 128)], every, Float32Array.of(feedback));
  }
  return out;
}

/** A Float32 distance is a hair off the whole sample, which leaves a trace on the sample beside it. */
const heard = (samples: Float32Array) =>
  [...samples.entries()].filter(([, x]) => x > 0.01).map(([frame, x]) => [frame, near(x)]);
const near = (x: number) => Math.round(x * 100) / 100;

describe('Echo', () => {
  it('repeats at exact distances, each time weaker, and leaves the original to others', () => {
    expect(heard(repeats(() => 1000 / RATE, 0.5, 3500))).toEqual([
      [1010, 1],
      [2010, 0.5],
      [3010, 0.25],
    ]);
  });

  it('repeats once without feedback', () => {
    expect(heard(repeats(() => 1000 / RATE, 0))).toEqual([[1010, 1]]);
  });

  it('puts a repeat between two samples where the beat falls there', () => {
    expect(heard(repeats(() => 1000.25 / RATE, 0))).toEqual([
      [1010, 0.75],
      [1011, 0.25],
    ]);
  });

  it('follows a new distance', () => {
    const out = heard(repeats((frame) => (frame < 1500 ? 1000 : 1200) / RATE, 0.5));
    expect(out.map(([frame]) => frame)).toEqual([1010, 2210, 3410, 4610, 5810]);
  });
});
