import { describe, expect, it } from 'vitest';
import { padSettings } from './pad.ts';

const at = (x: number, y: number) => padSettings(x, y, 24_000);
const REST = at(0, 0);

describe('padSettings', () => {
  it('does nothing in the first 8 % around the middle, and starts from there without a jump', () => {
    expect(at(0.08, -0.08)).toEqual(REST);
    expect(at(-0.08, 0.08)).toEqual(REST);
    expect(REST).toMatchObject({ swirl: 0, echoSend: 0, echoWet: 0 });
    expect(at(0.081, 0).highPassHz).toBeLessThan(21);
    expect(at(-0.081, 0).lowPassHz).toBeGreaterThan(19_000);
    expect(at(0, 0.081).echoWet).toBeLessThan(0.01);
  });

  it('gives each direction its own effect', () => {
    expect(at(-1, 0)).toEqual({
      ...REST,
      lowPassHz: expect.closeTo(200),
      lowPassQ: expect.closeTo(6),
    });
    expect(at(1, 0)).toEqual({
      ...REST,
      highPassHz: expect.closeTo(2000),
      highPassQ: expect.closeTo(6),
    });
    expect(at(0, 1)).toEqual({ ...REST, echoSend: 1, echoWet: 0.8, echoFeedback: 0.6 });
    expect(at(0, -1)).toEqual({ ...REST, swirl: 1, swirlFeedback: 0.7 });
  });

  it('combines both directions in a corner', () => {
    expect(at(-1, 1)).toEqual({
      ...at(0, 1),
      lowPassHz: at(-1, 0).lowPassHz,
      lowPassQ: at(-1, 0).lowPassQ,
    });
  });

  it('moves a cutoff by equal intervals', () => {
    const [a, b, c] = [0.4, 0.6, 0.8].map((x) => at(x, 0).highPassHz) as [number, number, number];
    expect(b / a).toBeCloseTo(c / b);
  });
});
