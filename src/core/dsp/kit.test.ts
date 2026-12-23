import { describe, expect, it } from 'vitest';
import { PowerSpectrum } from '../lib/fft.ts';
import { BASS_HZ, BASSES, INSTRUMENTS, strike, strikeInParts } from './kit.ts';

const RATE = 48_000;
const peak = (samples: Float32Array) => samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0);

describe.each(INSTRUMENTS)('%s', (instrument) => {
  const sides = strike(instrument, RATE);

  it('stays below full scale, and has gone when it ends', () => {
    for (const samples of sides) {
      expect(peak(samples)).toBeLessThan(1);
      expect(peak(samples)).toBeGreaterThan(0.25);
      expect(peak(samples.subarray(-24))).toBeLessThan(0.05);
    }
  });

  it('is the same every time', () => {
    expect(strike(instrument, RATE)).toEqual(sides);
  });
});

it('rests often enough while it makes a sound for a page to draw in between', () => {
  // The dearest of all. A Mac needs 60 ms for the whole of it.
  const parts = [...strikeInParts('picked', RATE)].length;
  expect(parts).toBeGreaterThan(100);
});

it.each(BASSES)('makes %s at the note it promises, and the same on both sides', (bass) => {
  const size = 32_768;
  const spectrum = new PowerSpectrum(size);
  const lowest = Math.round((BASS_HZ * size) / RATE);
  const levels = strike(bass, RATE).map((samples) => {
    const bins = new Float64Array(spectrum.bins);
    spectrum.read(samples, 0, bins);
    // Below the first overtone nothing is stronger than the note itself.
    const low = bins.subarray(0, Math.round(1.5 * lowest));
    expect(Math.abs(low.indexOf(Math.max(...low)) - lowest)).toBeLessThanOrEqual(1);
    return bins[lowest]!;
  }) as [number, number];
  expect(Math.abs(10 * Math.log10(levels[0] / levels[1]))).toBeLessThan(1);
});
