import { describe, expect, it } from 'vitest';
import { fakePack } from './fake-pack.ts';
import {
  diceOf,
  draw,
  drawLength,
  freshness,
  nextStyle,
  openingStyle,
  temperOf,
} from './journey.ts';
import { STYLES, type StyleId } from './loops.ts';
import {
  isRowMet,
  playRegulars,
  playStrangers,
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
    for (const style of STYLES) expect(all[style]).toBeCloseTo(1 / 7, 1);
  });

  it('is hardly ever that of last night: 0.03, 0.25 and 0.6 of the usual chance', () => {
    const nights = [night('rock'), night('metal'), night('cumbia')];
    const all = shares((seed) => openingStyle({ styles: STYLES, nights }, diceOf(seed, 1)));
    const usual = 1 / (4 + 0.03 + 0.25 + 0.6);
    expect(all.rock ?? 0).toBeLessThan(0.02);
    expect(all.metal).toBeCloseTo(0.25 * usual, 1);
    expect(all.cumbia).toBeCloseTo(0.6 * usual, 1);
    expect(all.electronic).toBeCloseTo(usual, 1);
  });
});

describe('the style that follows', () => {
  const after = (route: readonly StyleId[], nights: readonly Night[] = []) =>
    shares((seed) => nextStyle({ styles: STYLES, nights, route }, diceOf(seed)));

  it('stays in the same tempo after the first one', () => {
    expect(Object.keys(after(['rock'])).toSorted()).toEqual([
      'electronic',
      'metal',
      'metalcore',
      'tropical',
    ]);
    expect(Object.keys(after(['cumbia']))).toEqual(['reggaeton']);
  });

  it('has the other tempo after 2 slow ones, and after 5 fast ones', () => {
    const fast = ['rock', 'metal', 'metalcore', 'electronic', 'tropical'] as const;
    expect(Object.keys(after(['cumbia', 'reggaeton'])).toSorted()).toEqual([...fast].toSorted());
    expect(Object.keys(after(fast)).toSorted()).toEqual(['cumbia', 'reggaeton']);
  });

  it('never begins a night like one of the last ten, unless there is no other way', () => {
    const nights = [night('rock', 'metal', 'metalcore'), night('rock', 'metal', 'tropical')];
    const all = after(['rock', 'metal'], nights);
    expect(all.metalcore).toBeUndefined();
    expect(all.tropical).toBeUndefined();
    const styles = ['metal', 'metalcore'] as const;
    expect(nextStyle({ styles, nights, route: ['rock', 'metal'] }, diceOf(1))).toBe('metalcore');
  });

  it('is nothing when there is only one', () => {
    expect(nextStyle({ styles: ['rock'], nights: [], route: ['rock'] }, diceOf(1))).toBeUndefined();
  });
});

describe('how long a style stays', () => {
  const lengths = (style: StyleId, isFirst: boolean) => {
    const all = seeds.slice(0, 500).map((seed) => drawLength(style, isFirst, diceOf(seed)));
    return [Math.min(...all), Math.max(...all)];
  };

  it('is 4 to 6 phrases for the first one, 6 to 11 for fast ones and 5 to 8 for slow ones', () => {
    expect(lengths('rock', true)).toEqual([4, 6]);
    expect(lengths('cumbia', true)).toEqual([4, 6]);
    expect(lengths('rock', false)).toEqual([6, 11]);
    expect(lengths('cumbia', false)).toEqual([5, 8]);
  });
});

describe('loops that were heard already', () => {
  it('have 0.05, 0.2 and 0.5 of the usual chance after one, two and three nights, and 0.08 tonight', () => {
    const nights = ['a', 'b', 'c', 'd'].map((id) => ({ ...night(), sounds: [id] }));
    const chanceOf = freshness(nights, new Set(['a', 'e']));
    expect(chanceOf('a')).toBeCloseTo(0.05 * 0.08, 6);
    expect(['b', 'c', 'd', 'e', 'f'].map(chanceOf)).toEqual([0.2, 0.5, 1, 0.08, 1]);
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

describe('200 nights of half an hour, each for another listener', () => {
  const pack = fakePack();
  const rows = scoreStrangers(pack, playStrangers(pack, 200));
  it.each(rows)('$test: $what is $value', (row) => {
    expect(row).toSatisfy(isRowMet);
  });
});

describe('200 nights of half an hour, one after the other for one listener', () => {
  const pack = fakePack();
  const rows = scoreRegulars(pack, playRegulars(pack, 200));
  it.each(rows)('$test: $what is $value', (row) => {
    expect(row).toSatisfy(isRowMet);
  });
});
