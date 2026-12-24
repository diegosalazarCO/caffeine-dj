import { describe, expect, it } from 'vitest';
import { fakePack } from './fake-pack.ts';
import {
  diceOf,
  draw,
  drawLength,
  drawStay,
  freshness,
  genresOf,
  nextStyle,
  openingStyle,
  temperOf,
  type Journey,
} from './journey.ts';
import { ROOMS, STYLE, STYLES, type StyleId } from './loops.ts';
import {
  isRowMet,
  playLocked,
  playRegulars,
  playStrangers,
  scoreLocked,
  scoreRegulars,
  scoreStrangers,
  timetable,
} from './measures.ts';
import type { Night } from './ports.ts';

const seeds = Array.from({ length: 4000 }, (_, i) => i);
const night = (...route: readonly StyleId[]): Night => ({ seed: 0, route, sounds: [] });

/** How often each of them is drawn. */
function shares<T extends string>(
  drawn: (seed: number) => T | undefined,
): Partial<Record<T, number>> {
  const all: Partial<Record<T, number>> = {};
  for (const seed of seeds) {
    const one = drawn(seed);
    if (one) all[one] = (all[one] ?? 0) + 1 / seeds.length;
  }
  return all;
}

describe('dice', () => {
  it('fall the same for the same numbers, and differently for others', () => {
    const throws = (...numbers: readonly number[]) => {
      const random = diceOf(...numbers);
      return [random(), random(), random()];
    };
    expect(throws(5, 0, 1)).toEqual(throws(5, 0, 1));
    expect(throws(5, 0, 1)).not.toEqual(throws(5, 1, 0));
    expect(throws(5, 0, 1)).not.toEqual(throws(6, 0, 1));
  });

  it('never choose what has no chance', () => {
    expect(draw(['a', 'b'], (each) => (each === 'a' ? 0 : 0.001), diceOf(1))).toBe('b');
    expect(draw(['a', 'b'], () => 0, diceOf(1))).toBeUndefined();
  });

  it('give each night a taste between 0.6 and 1.5', () => {
    const tastes = seeds.slice(0, 200).flatMap((seed) => Object.values(temperOf(seed)));
    expect(Math.min(...tastes)).toBeGreaterThanOrEqual(0.6);
    expect(Math.max(...tastes)).toBeLessThanOrEqual(1.5);
    expect(Math.min(...tastes)).toBeLessThan(0.62);
    expect(Math.max(...tastes)).toBeGreaterThan(1.48);
  });
});

describe('the style that opens', () => {
  it('is any of them when nobody was here before', () => {
    const all = shares((seed) => openingStyle({ styles: STYLES, nights: [] }, diceOf(seed, 1)));
    for (const style of STYLES) expect(all[style]).toBeCloseTo(1 / 9, 1);
  });

  it('is hardly ever that of last night: 0.03, 0.25 and 0.6 of the usual chance', () => {
    const nights = [night('rock'), night('metal'), night('cumbia')];
    const all = shares((seed) => openingStyle({ styles: STYLES, nights }, diceOf(seed, 1)));
    const usual = 1 / (6 + 0.03 + 0.25 + 0.6);
    expect(all.rock ?? 0).toBeLessThan(0.02);
    expect(all.metal).toBeCloseTo(0.25 * usual, 1);
    expect(all.cumbia).toBeCloseTo(0.6 * usual, 1);
    expect(all.electronic).toBeCloseTo(usual, 1);
  });
});

describe('the style that follows', () => {
  const after = (
    route: readonly StyleId[],
    { stay = 1, nights = [], styles = STYLES }: Partial<Journey & { stay: number }> = {},
  ) => shares((seed) => nextStyle({ styles, nights, route }, stay, diceOf(seed)));
  const namesOf = (shared: Partial<Record<StyleId, number>>) => Object.keys(shared).toSorted();

  it('is the same one until it has stayed for so many variations', () => {
    expect(after(['rock'], { stay: 3 })).toEqual({ rock: expect.closeTo(1, 6) });
    expect(after(['rock', 'rock'], { stay: 3 })).toEqual({ rock: expect.closeTo(1, 6) });
    expect(after(['rock', 'rock', 'rock'], { stay: 3 }).rock).toBeUndefined();
    // What was heard of it before another one does not count.
    const back = ['rock', 'rock', 'rock', 'metal', 'rock'] as const;
    expect(namesOf(after(back, { stay: 2 }))).toEqual(['rock']);
  });

  it('is one that is near', () => {
    for (const style of STYLES)
      expect(namesOf(after([style]))).toEqual(STYLE[style].near.toSorted());
  });

  it('is rather one of the same tempo, and rather one that was not heard for longest', () => {
    // From tropical, cumbia, reggaeton and house are near, and all of them have another tempo.
    const electronic = after(['electronic']);
    expect(electronic.house).toBeCloseTo(0.6 / 2.6, 1);
    expect(electronic.rock).toBeCloseTo(1 / 2.6, 1);
    const wellKnown = after(['rock', 'metal', 'metalcore']);
    expect(wellKnown.electronic!).toBeGreaterThan(wellKnown.rock!);
    expect(wellKnown.rock!).toBeGreaterThan(wellKnown.metal ?? 0);
  });

  it('is any other one when none that is near may be played', () => {
    expect(namesOf(after(['metal'], { styles: ['metal', 'house', 'dembow'] }))).toEqual([
      ...['dembow', 'house'],
    ]);
  });

  it('never begins a night like one of the last ten, unless there is no other way', () => {
    const nights = [
      night('rock', 'rock', 'metalcore', 'metal', 'metal'),
      night('rock', 'metalcore', 'rock'),
    ];
    const route = ['rock', 'rock', 'metalcore'] as const;
    expect(namesOf(after(route, { nights }))).toEqual(['electronic']);
    const styles = ['rock', 'metal', 'metalcore'] as const;
    expect(namesOf(after(route, { nights, styles }))).toEqual(['metal', 'rock']);
  });

  it('is the only one, for as long as only that may be played', () => {
    expect(namesOf(after(['rock'], { styles: ['rock'] }))).toEqual(['rock']);
    const long = Array.from({ length: 40 }, () => 'rock' as const);
    expect(namesOf(after(long, { styles: ['rock'] }))).toEqual(['rock']);
  });

  it('leaves one that may not be played any more, however short it was heard', () => {
    expect(namesOf(after(['rock'], { stay: 5, styles: ['house'] }))).toEqual(['house']);
  });
});

it('counts a genre once for as long as it stays', () => {
  expect(genresOf(['rock', 'rock', 'metal', 'rock', 'rock'])).toEqual(['rock', 'metal', 'rock']);
  expect(genresOf([])).toEqual([]);
});

describe('the genre that follows where some are locked in', () => {
  /** The genres of a night, one after the other: with one variation each, they follow each other as fast as they can. */
  const genresAfter = (styles: readonly StyleId[], seed: number, count: number) => {
    const route = [styles[seed % styles.length]!];
    for (let i = 1; i < count; i++)
      route.push(nextStyle({ styles, nights: [], route, areLocked: true }, 1, diceOf(seed, i))!);
    return route;
  };
  const setsOf = (
    count: number,
    from: readonly StyleId[] = STYLES,
  ): readonly (readonly StyleId[])[] =>
    count === 0
      ? [[]]
      : from.flatMap((style, i) =>
          setsOf(count - 1, from.slice(i + 1)).map((rest): readonly StyleId[] => [style, ...rest]),
        );

  it.each([3, 4])('gives each its turn, in every set of %i', (count) => {
    const sets = setsOf(count);
    expect(sets).toHaveLength(count === 3 ? 84 : 126);
    const late = sets.flatMap((styles) =>
      [1, 2, 3].flatMap((seed) => {
        const genres = genresAfter(styles, seed, 40);
        // Nobody waits for longer than the others need for two turns each.
        const isLeftOut = genres
          .slice(0, -2 * count)
          .some((_, i) => new Set(genres.slice(i, i + 2 * count)).size < count);
        return isLeftOut ? [`${styles.join()} ${seed}`] : [];
      }),
    );
    expect(late).toEqual([]);
  });

  it('is not always the same order', () => {
    const orders = [1, 5, 9, 13, 17, 21, 25, 29].map((seed) =>
      genresAfter(['rock', 'house', 'tropical', 'dembow'], seed, 12).join(),
    );
    expect(new Set(orders).size).toBeGreaterThan(3);
  });
});

describe('how long it stays', () => {
  const rangeOf = (drawn: (seed: number) => number) => {
    const all = seeds.slice(0, 500).map(drawn);
    return [Math.min(...all), Math.max(...all)];
  };

  it('is 3 to 5 variations for a genre, and 2 to 4 when some are locked in', () => {
    expect(rangeOf((seed) => drawStay(false, diceOf(seed)))).toEqual([3, 5]);
    expect(rangeOf((seed) => drawStay(true, diceOf(seed)))).toEqual([2, 4]);
  });

  const phraseS = (style: StyleId) => (32 * ROOMS[STYLE[style].room].beatFrames) / 48_000;

  it.each<[StyleId, readonly number[], readonly number[]]>([
    ['rock', [6, 8], [4, 6]],
    ['house', [6, 8], [4, 5]],
    ['cumbia', [5, 6], [3, 4]],
    ['dembow', [4, 6], [3, 4]],
  ])(
    'is about 80 to 120 s for a variation of %s, and less for the first',
    (style, usual, first) => {
      expect(rangeOf((seed) => drawLength(style, false, diceOf(seed)))).toEqual(usual);
      expect(rangeOf((seed) => drawLength(style, true, diceOf(seed)))).toEqual(first);
      expect(usual[0]! * phraseS(style)).toBeGreaterThan(78);
      expect(usual[1]! * phraseS(style)).toBeLessThan(124);
    },
  );
});

describe('loops that were heard already', () => {
  it('have 0.05, 0.2 and 0.5 of the usual chance after one, two and three nights', () => {
    const nights = ['a', 'b', 'c', 'd'].map((id) => ({ ...night(), sounds: [id] }));
    expect(['a', 'b', 'c', 'd', 'e'].map(freshness(nights, []))).toEqual([0.05, 0.2, 0.5, 1, 1]);
  });

  /** The chance of `a` when it was in these variations of tonight, the last one of which was so long ago. */
  const chanceAfter = (uses: number, ago: number, nights: readonly Night[] = []) => {
    const tonight = [...Array(uses).fill('a'), ...Array(ago - 1).fill('b')];
    return freshness(
      nights,
      tonight.map((id: string) => new Set(id)),
    )('a');
  };

  it('come back bit by bit after they were heard tonight, over eight variations', () => {
    expect(chanceAfter(1, 8)).toBeCloseTo(0.08, 6);
    expect(chanceAfter(1, 20)).toBeCloseTo(0.08, 6);
    expect(chanceAfter(1, 4)).toBeCloseTo(0.08 / 4, 6);
    expect(chanceAfter(1, 2)).toBeCloseTo(0.08 / 16, 6);
    expect(chanceAfter(1, 4, [{ ...night(), sounds: ['a'] }])).toBeCloseTo(0.05 * 0.02, 6);
  });

  it('have less chance the more often they were heard tonight', () => {
    expect([1, 2, 4].map((uses) => chanceAfter(uses, 8))).toEqual([0.08, 0.04, 0.02]);
  });

  it('have next to none right after they were heard, and still less than any other one', () => {
    expect(chanceAfter(1, 1)).toBe(0.0001);
    // One that was heard in ten variations tonight, the last time two ago, still comes first.
    expect(chanceAfter(10, 2)).toBeGreaterThan(chanceAfter(1, 1));
  });
});

describe('the measure of a timetable', () => {
  it('finds one value or two in turn that repeat', () => {
    expect(timetable([4, 4, 4, 4])).toBe(1);
    expect(timetable([4, 8, 4, 8, 4, 8])).toBe(1);
    expect(timetable([4, 8, 12, 4, 16, 20])).toBeLessThan(0.4);
  });

  it('is far above the limit where the DJ changes something every 8 bars', () => {
    const gaps = [8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 4];
    expect(timetable(gaps)).toBeCloseTo(15 / 16, 6);
    expect(timetable(gaps)).toBeGreaterThan(0.12);
  });
});

describe('nights of half an hour', () => {
  const pack = fakePack();
  const strangers = playStrangers(pack, 200);

  it.each(scoreStrangers(pack, strangers))('$test: $what is $value for 200 listeners', (row) => {
    expect(row).toSatisfy(isRowMet);
  });

  it.each(scoreRegulars(pack, playRegulars(pack, 200)))(
    '$test: $what is $value for one listener on 200 nights',
    (row) => {
      expect(row).toSatisfy(isRowMet);
    },
  );
});

describe('hours that are locked to one genre', () => {
  const pack = fakePack();
  it.each(scoreLocked(pack, playLocked(pack, 3)))('$test: $what is $value', (row) => {
    expect(row).toSatisfy(isRowMet);
  });
});
