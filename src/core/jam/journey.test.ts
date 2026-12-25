import { describe, expect, it } from 'vitest';
import { fakePack } from './fake-pack.ts';
import {
  diceOf,
  draw,
  drawLength,
  drawStay,
  freshness,
  genresOf,
  nextSpot,
  openingSpot,
  spotAmong,
  temperOf,
  type Journey,
  type Spot,
} from './journey.ts';
import {
  homesIn,
  ROOM_IDS,
  ROOMS,
  STYLE,
  STYLES,
  type Home,
  type RoomId,
  type StyleId,
} from './loops.ts';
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
/** So many songs that nothing is ever worn out. */
const spot = (style: StyleId, room: RoomId = 'fast', songs = 1000): Spot => ({
  ...{ style, room, songs },
});
/** All genres in one and the same tempo. */
const inOneTempo = STYLES.map((style) => spot(style));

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

describe('what opens', () => {
  const opens = (spots: readonly Spot[], nights: readonly Night[] = []) => ({
    styles: shares((seed) => openingSpot({ spots, nights }, diceOf(seed, 1))?.style),
    rooms: shares((seed) => openingSpot({ spots, nights }, diceOf(seed, 1))?.room),
  });

  it('is any of the genres when nobody was here before', () => {
    const { styles } = opens(inOneTempo);
    for (const style of STYLES) expect(styles[style]).toBeCloseTo(1 / STYLES.length, 1);
  });

  it('is hardly ever that of last night: 0.03, 0.25 and 0.6 of the usual chance', () => {
    const nights = [night('rock'), night('metal'), night('cumbia')];
    const { styles } = opens(inOneTempo, nights);
    const usual = 1 / (STYLES.length - 3 + 0.03 + 0.25 + 0.6);
    expect(styles.rock ?? 0).toBeLessThan(0.02);
    expect(styles.metal).toBeCloseTo(0.25 * usual, 1);
    expect(styles.cumbia).toBeCloseTo(0.6 * usual, 1);
    expect(styles.electronic).toBeCloseTo(usual, 1);
  });

  it('is rather a tempo with many songs, by the square root of how many', () => {
    const { rooms } = opens([spot('metal', 'dembow', 4), spot('metal', 'rush', 36)]);
    expect(rooms.dembow).toBeCloseTo(2 / 8, 1);
    expect(rooms.rush).toBeCloseTo(6 / 8, 1);
  });

  it('is no more often a genre that has many tempos', () => {
    const metal = ROOM_IDS.map((room) => spot('metal', room));
    expect(opens([spot('rock'), ...metal]).styles.metal).toBeCloseTo(1 / 2, 1);
  });
});

describe('the genre that follows', () => {
  const after = (
    route: readonly (StyleId | Home)[],
    { stay = 1, nights = [], spots = inOneTempo }: Partial<Journey & { stay: number }> = {},
  ) => {
    const homes = route.map((each) => (typeof each === 'string' ? spot(each) : each));
    return shares((seed) => nextSpot({ spots, nights, route: homes }, stay, diceOf(seed))?.style);
  };
  const only = (...styles: readonly StyleId[]) => styles.map((style) => spot(style));
  const namesOf = (shared: Partial<Record<StyleId, number>>) => Object.keys(shared).toSorted();

  it('is the same one until it has stayed for so many variations', () => {
    expect(after(['rock'], { stay: 3 })).toEqual({ rock: expect.closeTo(1, 6) });
    expect(after(['rock', 'rock'], { stay: 3 })).toEqual({ rock: expect.closeTo(1, 6) });
    expect(after(['rock', 'rock', 'rock'], { stay: 3 }).rock).toBeUndefined();
    // What was heard of it before another one does not count.
    const back = ['rock', 'rock', 'rock', 'metal', 'rock'] as const;
    expect(namesOf(after(back, { stay: 2 }))).toEqual(['rock']);
    // Another tempo is no other genre.
    const spots = [spot('metal', 'house'), ...inOneTempo];
    const wide = [spot('metal', 'house'), spot('metal', 'house'), spot('metal')];
    expect(after(wide, { stay: 3, spots }).metal).toBeUndefined();
  });

  it('is one that is near', () => {
    for (const style of STYLES)
      expect(namesOf(after([style]))).toEqual(STYLE[style].near.toSorted());
  });

  it('is rather one that has the tempo that plays, and rather one that was not heard for longest', () => {
    const spots = [
      ...only('rock', 'metalcore', 'metal', 'tropical'),
      ...[spot('metal', 'rush'), spot('rave', 'house'), spot('rave', 'rush')],
    ];
    const rock = after(['rock'], { spots });
    expect(rock.rave).toBeCloseTo(0.6 / 3.6, 1);
    expect(rock.metal).toBeCloseTo(1 / 3.6, 1);
    const wellKnown = after(['rock', 'metal', 'metalcore']);
    expect(wellKnown.dubstep!).toBeGreaterThan(wellKnown.rock!);
    expect(wellKnown.rock!).toBeGreaterThan(wellKnown.metal ?? 0);
  });

  it('is not the one before the last while another one is near', () => {
    const back = after(['salsa', 'vallenato']);
    expect(namesOf(back)).toEqual(['cumbia', 'tropical']);
    const spots = only('salsa', 'vallenato', 'house');
    expect(namesOf(after(['salsa', 'vallenato'], { spots }))).toEqual(['salsa']);
  });

  it('is any other one when none that is near may be played', () => {
    expect(namesOf(after(['metal'], { spots: only('metal', 'house', 'dembow') }))).toEqual([
      ...['dembow', 'house'],
    ]);
  });

  it('never begins a night like one of the last ten, unless there is no other way', () => {
    const nights = [
      night('rock', 'rock', 'metalcore', 'metal', 'metal'),
      night('rock', 'metalcore', 'rock'),
    ];
    const route = ['rock', 'rock', 'metalcore'] as const;
    expect(namesOf(after(route, { nights }))).toEqual(['dubstep']);
    const spots = only('rock', 'metal', 'metalcore');
    expect(namesOf(after(route, { nights, spots }))).toEqual(['metal', 'rock']);
  });

  it('is the only one, for as long as only that may be played', () => {
    const spots = only('rock');
    expect(namesOf(after(['rock'], { spots }))).toEqual(['rock']);
    const long = Array.from({ length: 40 }, () => 'rock' as const);
    expect(namesOf(after(long, { spots }))).toEqual(['rock']);
  });

  it('leaves one that may not be played any more, however short it was heard', () => {
    expect(namesOf(after(['rock'], { stay: 5, spots: only('house') }))).toEqual(['house']);
  });
});

describe('the tempo that follows', () => {
  const METAL = (['dembow', 'house', 'fast', 'rush'] as const).map((room) => spot('metal', room));
  const metal = (...rooms: readonly RoomId[]) => rooms.map((room) => spot('metal', room));
  const roomsAfter = (route: readonly Home[], own: readonly Spot[] = METAL) =>
    shares((seed) => spotAmong(own, route, diceOf(seed))?.room);
  /** Of those that are another one. */
  const movesAfter = (route: readonly Home[], own?: readonly Spot[]) => {
    const all = roomsAfter(route, own);
    const { room: now } = route.at(-1)!;
    const moves = Object.entries(all).filter(([room]) => room !== now);
    return Object.fromEntries(moves.map(([room, share]) => [room, share / (1 - (all[now] ?? 0))]));
  };

  it('is the same one for 2 variations of a genre, and then in half of the cases', () => {
    expect(roomsAfter(metal('house'))).toEqual({ house: expect.closeTo(1, 6) });
    expect(roomsAfter(metal('fast', 'fast', 'house'))).toEqual({ house: expect.closeTo(1, 6) });
    expect(roomsAfter(metal('house', 'house')).house).toBeCloseTo(0.5, 1);
    expect(roomsAfter(metal('house', 'house', 'house', 'house')).house).toBeCloseTo(0.5, 1);
    // What was heard of it in the genre before does not count.
    const entered = [spot('rave', 'house'), spot('rave', 'house'), spot('metal', 'house')];
    expect(roomsAfter(entered)).toEqual({ house: expect.closeTo(1, 6) });
  });

  it('is rather the neighbour than one far away: its chances halve with every 9 %', () => {
    const moves = movesAfter(metal('house', 'house'));
    const chances = { fast: 0.9 ** 8, rush: 0.8 ** 8, dembow: 0.75 ** 8 };
    const all = chances.fast + chances.rush + chances.dembow;
    expect(moves.fast).toBeCloseTo(chances.fast / all, 1);
    expect(moves.rush).toBeCloseTo(chances.rush / all, 1);
    expect(moves.dembow).toBeCloseTo(chances.dembow / all, 1);
  });

  it('goes rather on than back, and turns where there is nothing further on', () => {
    const up = movesAfter(metal('house', 'house', 'fast', 'fast'));
    const down = movesAfter(metal('rush', 'rush', 'fast', 'fast'));
    expect(up.rush).toBeGreaterThan(0.6);
    expect(down.rush).toBeLessThan(0.35);
    // At the end of the line the neighbour is the likeliest again.
    const end = movesAfter(metal('fast', 'fast', 'rush', 'rush'));
    expect(end.fast).toBeGreaterThan(end.house!);
    expect(end.fast).toBeGreaterThan(0.5);
  });

  it('is rather one with many songs, by the square root of how many', () => {
    const own = [
      spot('metal', 'house', 400),
      spot('metal', 'fast', 100),
      spot('metal', 'rush', 400),
    ];
    const moves = movesAfter(metal('house', 'house'), own);
    const [fast, rush] = [0.9 ** 8, 2 * 0.8 ** 8];
    expect(moves.rush).toBeCloseTo(rush / (fast + rush), 1);
    // It is left sooner, too, when the others have more.
    const small = [spot('metal', 'house', 100), spot('metal', 'fast', 900)];
    expect(roomsAfter(metal('house', 'house'), small).house).toBeCloseTo(1 / 4, 1);
  });

  it('is less and less one whose songs had their turns already', () => {
    const own = [spot('metal', 'house', 20), spot('metal', 'fast', 4)];
    const visits = (count: number) =>
      roomsAfter(
        Array.from({ length: count }, () => metal('fast', 'fast', 'house', 'house')).flat(),
        own,
      ).fast!;
    expect(visits(1)).toBeGreaterThan(visits(3));
    expect(visits(3)).toBeGreaterThan(visits(6));
    expect(visits(6)).toBeLessThan(0.1);
  });

  it('is another one at the latest when its songs come round again', () => {
    const own = [spot('metal', 'house', 5), spot('metal', 'fast', 5)];
    const stay = (count: number) =>
      roomsAfter(metal(...Array.from({ length: count }, () => 'house' as const)), own).house;
    expect(stay(4)).toBeGreaterThan(0.1);
    expect(stay(5)).toBeUndefined();
  });

  it('goes on into a new genre in 3 of 4 cases, and else is the nearest that this one has', () => {
    const rock = [spot('rock', 'fast'), spot('rock', 'fast')];
    expect(roomsAfter(rock).fast).toBeCloseTo(0.75, 1);
    // It may leave a tempo there that has only just begun.
    expect(roomsAfter(rock.slice(1)).fast).toBeCloseTo(0.75, 1);
    const slow = [spot('cumbia', 'slow')];
    expect(roomsAfter(slow)).toEqual({ dembow: expect.closeTo(1, 6) });
    expect(roomsAfter(slow, metal('house', 'fast', 'rush'))).toEqual({
      house: expect.closeTo(1, 6),
    });
  });

  it('does not come only for the last variation of a genre', () => {
    const spots = [...METAL, spot('rock')];
    const isMoved = (route: readonly Home[], stay: number) =>
      shares((seed) => {
        const next = nextSpot({ spots, nights: [], route }, stay, diceOf(seed))!;
        return next.style === 'rock' ? 'left' : next.room === 'house' ? 'stays' : 'moves';
      });
    const two = metal('house', 'house');
    expect(isMoved(two, 3)).toEqual({ stays: expect.closeTo(1, 6) });
    expect(isMoved(two, 4).moves).toBeCloseTo(0.5, 1);
    expect(isMoved(two, 2)).toEqual({ left: expect.closeTo(1, 6) });
    // A genre that is locked in alone has no last one.
    const alone = shares(
      (seed) => nextSpot({ spots: METAL, nights: [], route: two }, 3, diceOf(seed))!.room,
    );
    expect(alone.house).toBeCloseTo(0.5, 1);
  });

  it('is the only one that is left', () => {
    expect(roomsAfter(metal('house', 'house'), metal('house'))).toEqual({
      house: expect.closeTo(1, 6),
    });
    expect(roomsAfter(metal('house', 'house'), [])).toEqual({});
  });

  it('reaches every one of them in an hour of one genre, and no way is like another', () => {
    const ways = seeds.slice(0, 200).map((seed) => {
      const own = [4, 4, 9, 5].map((songs, i) => ({ ...METAL[i]!, songs }));
      const route: Home[] = [openingSpot({ spots: own, nights: [] }, diceOf(seed))!];
      while (route.length < 38) route.push(spotAmong(own, route, diceOf(seed, route.length))!);
      return route.map(({ room }) => room);
    });
    const missed = ways.filter((rooms) => new Set(rooms).size < METAL.length);
    expect(missed.length).toBeLessThan(0.05 * ways.length);
    expect(new Set(ways.map((rooms) => rooms.slice(0, 20).join())).size).toBe(ways.length);
  });
});

it('counts a genre once for as long as it stays', () => {
  expect(genresOf(['rock', 'rock', 'metal', 'rock', 'rock'])).toEqual(['rock', 'metal', 'rock']);
  expect(genresOf([])).toEqual([]);
});

describe('the genre that follows where some are locked in', () => {
  /** The genres of a night, one after the other: with one variation each, they follow each other as fast as they can. */
  const everywhere = homesIn(fakePack()).map(({ style, room }) => spot(style, room, 10));
  const genresAfter = (styles: readonly StyleId[], seed: number, count: number) => {
    const spots = everywhere.filter(({ style }) => styles.includes(style));
    const route = [spots.find(({ style }) => style === styles[seed % styles.length])!];
    for (let i = 1; i < count; i++)
      route.push(nextSpot({ spots, nights: [], route, areLocked: true }, 1, diceOf(seed, i))!);
    return route.map(({ style }) => style);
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
    expect(sets).toHaveLength(count === 3 ? 364 : 1001);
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
    for (const styles of [
      ['metal', 'rave', 'dubstep'],
      ['metal', 'rave', 'dubstep', 'rock'],
    ] as const) {
      // They all begin with the first one.
      const orders = Array.from({ length: 20 }, (_, i) =>
        genresAfter(styles, i * styles.length, 12).join(),
      );
      expect(new Set(orders).size).toBeGreaterThan(10);
    }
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

  const phraseS = (room: RoomId) => (32 * ROOMS[room].beatFrames) / 48_000;

  it.each<[RoomId, readonly number[], readonly number[]]>([
    ['rush', [7, 10], [5, 6]],
    ['fast', [6, 8], [4, 6]],
    ['house', [6, 8], [4, 5]],
    ['slow', [5, 6], [3, 4]],
    ['dembow', [4, 6], [3, 4]],
  ])('is about 80 to 120 s for a variation in %s, and less for the first', (room, usual, first) => {
    expect(rangeOf((seed) => drawLength(room, false, diceOf(seed)))).toEqual(usual);
    expect(rangeOf((seed) => drawLength(room, true, diceOf(seed)))).toEqual(first);
    expect(usual[0]! * phraseS(room)).toBeGreaterThan(78);
    expect(usual[1]! * phraseS(room)).toBeLessThan(124);
  });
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
