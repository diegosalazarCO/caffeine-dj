import { describe, expect, it } from 'vitest';
import { seededRandom } from '../fake-tracks.ts';
import { PowerSpectrum } from './fft.ts';

/** The definition, one bin at a time. */
function slowPower(samples: Float32Array, bin: number): number {
  let re = 0;
  let im = 0;
  samples.forEach((sample, i) => {
    const turn = (2 * Math.PI * i) / samples.length;
    const windowed = sample * (0.5 - 0.5 * Math.cos(turn));
    re += windowed * Math.cos(bin * turn);
    im -= windowed * Math.sin(bin * turn);
  });
  return re * re + im * im;
}

describe('PowerSpectrum', () => {
  it('agrees with the definition in every bin', () => {
    const random = seededRandom(1);
    const samples = Float32Array.from({ length: 64 }, () => 2 * random() - 1);
    const spectrum = new PowerSpectrum(64);
    const power = new Float64Array(spectrum.bins);
    spectrum.read(samples, 0, power);
    expect(spectrum.bins).toBe(32);
    power.forEach((value, bin) => expect(value).toBeCloseTo(slowPower(samples, bin), 9));
  });

  it('puts a sine in its own bin: a quarter of the size, squared', () => {
    const samples = Float32Array.from({ length: 2048 }, (_, i) =>
      Math.sin((2 * Math.PI * 40 * i) / 1024),
    );
    const power = new Float64Array(512);
    new PowerSpectrum(1024).read(samples, 500, power);
    expect(power[40]).toBeCloseTo(256 ** 2, 0);
    expect(power[45]).toBeLessThan(1e-3);
  });

  it('takes what lies outside the signal as silence', () => {
    const power = new Float64Array(32);
    new PowerSpectrum(64).read(new Float32Array(10).fill(1), 10, power);
    expect(Math.max(...power)).toBe(0);
  });
});
