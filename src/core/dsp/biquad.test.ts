import { describe, expect, it } from 'vitest';
import { gainToDb, powerToDb } from '../lib/decibels.ts';
import { asHeard, filtered, type Filter } from './biquad.ts';

const RATE = 48_000;
const tone = (hz: number) =>
  Float32Array.from({ length: RATE }, (_, i) => Math.sin((2 * Math.PI * hz * i) / RATE));
/** After the filter has settled. */
const rms = (samples: Float32Array) => {
  const late = samples.subarray(RATE / 2);
  return Math.sqrt(late.reduce((sum, x) => sum + x * x, 0) / late.length);
};
const changeDb = (hz: number, change: (samples: Float32Array) => Float32Array) =>
  gainToDb(rms(change(tone(hz))) / rms(tone(hz)));

describe('a filter', () => {
  const passes = (filter: Filter, hz: number) =>
    changeDb(hz, (samples) => filtered(samples, filter, RATE));

  it('takes 3 dB at its own frequency and 12 dB more with every octave', () => {
    const highPass: Filter = { kind: 'highPass', hz: 400, q: Math.SQRT1_2 };
    expect(passes(highPass, 400)).toBeCloseTo(-3, 1);
    expect(passes(highPass, 100)).toBeCloseTo(-24.1, 1);
    expect(passes(highPass, 6000)).toBeCloseTo(0, 1);
    const lowPass: Filter = { kind: 'lowPass', hz: 1000, q: Math.SQRT1_2 };
    expect(passes(lowPass, 1000)).toBeCloseTo(-3, 1);
    expect(passes(lowPass, 60)).toBeCloseTo(0, 1);
  });

  it('lifts one place, or everything above it', () => {
    expect(passes({ kind: 'bell', hz: 900, q: 1, gainDb: -5 }, 900)).toBeCloseTo(-5, 1);
    expect(passes({ kind: 'bell', hz: 900, q: 1, gainDb: -5 }, 60)).toBeCloseTo(0, 1);
    expect(passes({ kind: 'highShelf', hz: 1500, q: 0.7, gainDb: 4 }, 12_000)).toBeCloseTo(4, 1);
  });

  it('leaves the sound that it is given alone', () => {
    const samples = tone(1000);
    filtered(samples, { kind: 'lowPass', hz: 100, q: 1 }, RATE);
    expect(samples).toEqual(tone(1000));
  });
});

it('hears like a loudness meter', () => {
  // The two filters of ITU-R BS.1770 at 48 kHz, worked out from the numbers in its tables.
  const standard = (hz: number) => {
    const power = (b: readonly number[], a: readonly number[]) => {
      const turn = (2 * Math.PI * hz) / RATE;
      const size = (c: readonly number[]) =>
        c.reduce((sum, x, k) => sum + x * Math.cos(k * turn), 0) ** 2 +
        c.reduce((sum, x, k) => sum + x * Math.sin(k * turn), 0) ** 2;
      return size(b) / size(a);
    };
    const head = power(
      [1.53512485958697, -2.69169618940638, 1.19839281085285],
      [1, -1.69065929318241, 0.73248077421585],
    );
    const low = power([1, -2, 1], [1, -1.99004745483398, 0.99007225036621]);
    return powerToDb(head * low);
  };
  for (const hz of [40, 100, 1000, 3000, 10_000])
    expect(
      Math.abs(changeDb(hz, (samples) => asHeard(samples, RATE)) - standard(hz)),
      `${hz} Hz`,
    ).toBeLessThan(0.05);
});
