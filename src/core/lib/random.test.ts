import { expect, it } from 'vitest';
import { mean } from './stats.ts';
import { seededRandom } from './random.ts';

it('gives the same numbers for the same seed, spread evenly from 0 to 1', () => {
  const draw = (seed: number) => Array.from({ length: 10_000 }, seededRandom(seed));
  expect(draw(3)).toEqual(draw(3));
  expect(draw(3)).not.toEqual(draw(4));
  expect(mean(draw(3))).toBeCloseTo(0.5, 1);
  expect(draw(3).every((x) => x >= 0 && x < 1)).toBe(true);
});
