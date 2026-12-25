import { describe, expect, it } from 'vitest';
import { ENERGY, LEVELS } from '../levels.ts';
import { powerToDb } from '../lib/decibels.ts';
import { PowerSpectrum } from '../lib/fft.ts';
import { asHeard } from './biquad.ts';
import { BASS_HZ, BASSES, INSTRUMENTS, madeAtHz, peakS, strike, strikeInParts } from './kit.ts';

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

  it('has a level, and the energy that the loudness of a bridge is worked out from', () => {
    const [left, right] = sides.map((samples) => asHeard(samples, RATE));
    const energies = left!.map((x, i) => (x * x + right![i]! ** 2) / RATE);
    const total = energies.reduce((sum, energy) => sum + energy, 0);
    let [half, sum] = [0, 0];
    while (sum < total / 2) sum += energies[half++]!;
    const [db, halfS] = ENERGY[instrument];
    expect(Math.abs(powerToDb(total) - db)).toBeLessThan(0.1);
    expect(Math.abs(half / RATE - halfS)).toBeLessThan(0.001);
    expect(LEVELS[instrument]).toBeGreaterThan(0);
  });
});

/** The power of one frequency in a sound. */
function powerAt(samples: Float32Array, hz: number): number {
  let [re, im] = [0, 0];
  samples.forEach((x, i) => {
    // Without a window the lobes of the other tones would pull the peak to the side.
    const windowed = x * Math.sin((Math.PI * i) / samples.length) ** 2;
    re += windowed * Math.cos((2 * Math.PI * hz * i) / RATE);
    im += windowed * Math.sin((2 * Math.PI * hz * i) / RATE);
  });
  return re * re + im * im;
}

it.each(INSTRUMENTS.filter((instrument) => madeAtHz(instrument)))(
  'plays %s within 10 cents of the note it says',
  (instrument) => {
    const [left] = strike(instrument, RATE);
    const cents = Array.from({ length: 21 }, (_, i) => 5 * (i - 10));
    const powers = cents.map((off) => powerAt(left!, madeAtHz(instrument)! * 2 ** (off / 1200)));
    const highest = cents[powers.indexOf(Math.max(...powers))]!;
    expect(Math.abs(highest)).toBeLessThan(10);
  },
);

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

it('says at which note each sound is made, so that it can be played at others', () => {
  const madeAt = (hz: number | null) =>
    INSTRUMENTS.filter((instrument) => madeAtHz(instrument) === hz).toSorted();
  expect(madeAt(55)).toEqual(BASSES.toSorted());
  expect(madeAt(110)).toEqual(['chug', 'strum']);
  const others = ['bell', 'horn', 'keys', 'mallet', 'pluck', 'reed', 'stab', 'twang'];
  expect(madeAt(220)).toEqual(others);
  for (const drum of ['rockKick', 'clave', 'tambourine', 'swell'] as const)
    expect(madeAtHz(drum)).toBeNull();
});

it('knows where a cymbal that swells is loudest, and that all others begin at once', () => {
  for (const instrument of INSTRUMENTS)
    expect(peakS(instrument)).toBe(instrument === 'swell' ? 2.49 : 0);
  const [left] = strike('swell', RATE);
  const loudest = left!.indexOf(peak(left!));
  const quietest = left!.indexOf(-peak(left!));
  expect(Math.max(loudest, quietest) / RATE).toBeGreaterThan(2.3);
});
