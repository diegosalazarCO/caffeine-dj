import { expect, it } from 'vitest';
import { drawnInTurn, seededRandom } from './random.ts';

it('gives the same numbers for the same seed, and others for the next one', () => {
  const [a, b, c] = [seededRandom(7), seededRandom(7), seededRandom(8)];
  const first = [a(), a(), a()];
  expect([b(), b(), b()]).toEqual(first);
  expect([c(), c(), c()]).not.toEqual(first);
  for (const x of first) expect(x >= 0 && x < 1).toBe(true);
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
