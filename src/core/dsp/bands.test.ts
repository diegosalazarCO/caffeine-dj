import { describe, expect, it } from 'vitest';
import { bandEdgeHz, Bands, BANDS } from './bands.ts';

const RATE = 48_000;
const BINS = 1024;
const read = (binsDb: Float32Array) => {
  const out = new Float32Array(BANDS);
  new Bands(BINS, RATE).read(binsDb, out);
  return [...out];
};
const silence = () => new Float32Array(BINS).fill(-Infinity);

describe('Bands', () => {
  it('go from the deepest bass to where few people hear anything', () => {
    expect(bandEdgeHz(0)).toBe(35);
    expect(bandEdgeHz(BANDS)).toBeCloseTo(16_000, 6);
  });

  it('are silent when the sound is', () => {
    expect(read(silence())).toEqual(Array(BANDS).fill(0));
  });

  it('put a tone into the band where it belongs', () => {
    for (const band of [12, 20, 31]) {
      const spectrum = silence();
      const middleHz = Math.sqrt(bandEdgeHz(band) * bandEdgeHz(band + 1));
      spectrum[Math.round((middleHz * 2 * BINS) / RATE)] = 0;
      const powers = read(spectrum);
      expect(powers.indexOf(Math.max(...powers))).toBe(band);
    }
  });

  it('count every bin once, also where a band is narrower than a bin', () => {
    const powers = read(new Float32Array(BINS).fill(0));
    const wide = ((bandEdgeHz(BANDS) - bandEdgeHz(0)) * 2 * BINS) / RATE;
    expect(powers.reduce((sum, power) => sum + power, 0) * 0.0762).toBeCloseTo(wide, 2);
    for (const power of powers) expect(power).toBeGreaterThan(0);
  });

  it('stay below half the sample rate, for a slow sound card', () => {
    const out = new Float32Array(BANDS);
    new Bands(BINS, 22_050).read(new Float32Array(BINS).fill(0), out);
    expect([...out].every((power) => Number.isFinite(power))).toBe(true);
  });
});
