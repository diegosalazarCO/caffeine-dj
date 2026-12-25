import { expect, it } from 'vitest';
import { drawnInTurn, freshness, seededRandom } from './random.ts';
import { mean } from './stats.ts';

it('gives the same numbers for the same seed, spread evenly from 0 to 1', () => {
  const draw = (seed: number) => Array.from({ length: 10_000 }, seededRandom(seed));
  expect(draw(3)).toEqual(draw(3));
  expect(draw(3)).not.toEqual(draw(4));
  expect(mean(draw(3))).toBeCloseTo(0.5, 1);
  expect(draw(3).every((x) => x >= 0 && x < 1)).toBe(true);
});

it('gives nothing to what came last, less to what came before that, and all to the rest', () => {
  expect(['a', 'b', 'c'].map((each) => freshness(each, ['a', 'b']))).toEqual([0, 0.4, 1]);
  expect(freshness('a', [])).toBe(1);
});

it('draws by weight, and what has none comes last', () => {
  const weights = { often: 3, seldom: 1, never: 0 };
  const options = Object.keys(weights) as (keyof typeof weights)[];
  const random = seededRandom(1);
  let often = 0;
  for (let n = 0; n < 4000; n++) {
    const drawn = drawnInTurn(options, (option) => weights[option], random);
    expect(drawn.toSorted()).toEqual(options.toSorted());
    expect(drawn[2]).toBe('never');
    if (drawn[0] === 'often') often++;
  }
  expect(often / 4000).toBeCloseTo(0.75, 1);
});
