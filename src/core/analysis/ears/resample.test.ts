import { expect, test } from 'vitest';
import { resampler } from './resample.ts';

const tone = (hz: number, rateHz: number, count: number) =>
  Float32Array.from({ length: count }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rateHz));
const largest = (values: Float32Array) => Math.max(...values.map(Math.abs));
const resample = resampler(22_050, 16_000);

test('keeps tones below 6.9 kHz as they are, at the new rate', () => {
  for (const hz of [50, 1000, 6900]) {
    const resampled = resample(tone(hz, 22_050, 22_050), 1000, 8000);
    const wanted = tone(hz, 16_000, 9000).slice(1000);
    const error = largest(resampled.map((sample, i) => sample - wanted[i]!));
    expect(error, `${hz} Hz`).toBeLessThan(0.003);
  }
});

test('halves what is at 7.6 kHz, like the filter of the training songs', () => {
  expect(largest(resample(tone(7581, 22_050, 22_050), 1000, 8000))).toBeCloseTo(0.5, 1);
});

test('leaves out what is too high for the new rate, instead of folding it back', () => {
  for (const hz of [8300, 9500, 11_000])
    expect(largest(resample(tone(hz, 22_050, 22_050), 1000, 8000)), `${hz} Hz`).toBeLessThan(0.003);
});

test('is silent before and after the song', () => {
  const song = new Float32Array(2205).fill(1); // 1600 samples at the new rate
  const resampled = resample(song, -1000, 4000);
  expect(largest(resampled.slice(0, 900))).toBe(0);
  expect(resampled[1800]).toBeCloseTo(1, 3);
  expect(largest(resampled.slice(2700))).toBe(0);
});
