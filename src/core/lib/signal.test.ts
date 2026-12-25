import { describe, expect, it } from 'vitest';
import { autocorrelation, movingMean, peakOf, peakOffset } from './signal.ts';

describe('autocorrelation', () => {
  it('is 1 at zero and high again after every repeat', () => {
    const everyFifth = Float64Array.from({ length: 500 }, (_, i) => (i % 5 === 0 ? 1 : 0));
    const repeats = autocorrelation(everyFifth, 10);
    expect(repeats).toHaveLength(11);
    expect(repeats[0]).toBe(1);
    expect(repeats[5]).toBeCloseTo(1, 2);
    expect(repeats[10]).toBeCloseTo(1, 2);
    expect(repeats[3]).toBeLessThan(0);
  });

  it('is 0 for a curve that does not move', () => {
    expect([...autocorrelation(new Float64Array(10).fill(3), 3)]).toEqual([0, 0, 0, 0]);
  });
});

describe('movingMean', () => {
  it('averages both sides, and what there is at the ends', () => {
    expect([...movingMean(Float64Array.of(0, 3, 6, 9), 1)]).toEqual([1.5, 3, 6, 7.5]);
  });
});

describe('peakOffset', () => {
  it('finds the top of a parabola between the values', () => {
    const at = (x: number) => 5 - (x - 0.3) ** 2;
    expect(peakOffset(at(-1), at(0), at(1))).toBeCloseTo(0.3, 9);
  });

  it('stays put where there is no peak', () => {
    expect(peakOffset(2, 2, 2)).toBe(0);
  });
});

describe('peakOf', () => {
  it('takes the furthest sample from zero, on whichever side and in whichever channel it is', () => {
    expect(peakOf([Float32Array.of(0.5, -0.25), Float32Array.of(0.25, -0.75)])).toBe(0.75);
    expect(peakOf([new Float32Array(3)])).toBe(0);
  });
});
