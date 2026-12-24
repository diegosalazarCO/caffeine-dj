import { describe, expect, it } from 'vitest';
import { closeSeam } from './seam.ts';

const [FROM, TO] = [100, 1100];
/** Five periods fit into the loop, so it goes on for ever. */
const note = (frame: number) => Math.sin((2 * Math.PI * 5 * (frame - FROM)) / (TO - FROM));
const round = (samples: Float32Array) => Math.abs(samples[FROM]! - samples[TO - 1]!);

describe('closeSeam', () => {
  it('leaves a loop alone that is closed already', () => {
    const samples = Float32Array.from({ length: 1200 }, (_, i) => Math.fround(note(i % 1000)));
    const before = samples.slice();
    closeSeam(samples, FROM, TO, 50);
    expect(samples).toEqual(before);
  });

  it('takes away the jump, and touches nothing but the last frames', () => {
    // As a codec would: the same note, a little off in a different way at each end.
    const samples = Float32Array.from(
      { length: 1200 },
      (_, i) => note(i) + (i < 600 ? 0.01 : -0.01),
    );
    const before = samples.slice();
    const step = Math.abs(note(FROM) - note(FROM - 1));
    expect(round(samples)).toBeGreaterThan(step + 0.019);
    closeSeam(samples, FROM, TO, 50);
    expect(round(samples)).toBeCloseTo(step, 6);
    expect(samples.subarray(0, TO - 50)).toEqual(before.subarray(0, TO - 50));
    expect(samples.subarray(TO)).toEqual(before.subarray(TO));
    for (let i = TO - 50; i < TO; i++)
      expect(Math.abs(samples[i]! - samples[i - 1]!)).toBeLessThan(step + 0.001);
  });

  it('takes what there is when little comes before the beginning', () => {
    const samples = Float32Array.of(5, 1, 1, 1, 1, 9);
    closeSeam(samples, 1, 5, 3);
    expect([...samples]).toEqual([5, 1, 1, 1, 5, 9]);
    const nothing = Float32Array.of(1, 2, 3);
    closeSeam(nothing, 0, 3, 3);
    expect([...nothing]).toEqual([1, 2, 3]);
  });
});
