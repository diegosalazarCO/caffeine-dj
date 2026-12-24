import { beforeEach, expect, it, vi } from 'vitest';
import type { Night } from '../core/jam/ports.ts';
import { createNights } from './nights.ts';

const setItem = vi.fn<(key: string, value: string) => void>();
const getItem = vi.fn<(key: string) => string | null>();

beforeEach(() => {
  const stored = new Map<string, string>();
  setItem.mockReset().mockImplementation((key, value) => void stored.set(key, value));
  getItem.mockReset().mockImplementation((key) => stored.get(key) ?? null);
  vi.stubGlobal('localStorage', { getItem, setItem });
});

const night = (seed: number, more: Partial<Night> = {}): Night => ({
  ...{ seed, route: ['rock', 'cumbia'], sounds: [`sound-${seed}`] },
  ...more,
});

it('knows no night on the first visit', () => {
  expect(createNights().past()).toEqual([]);
});

it('has the latest night first, also on the next visit', () => {
  const book = createNights();
  for (const seed of [1, 2]) book.keep(night(seed));
  expect(createNights().past()).toEqual([night(2), night(1)]);
});

it('writes one evening again and again as it grows, and keeps it once', () => {
  const book = createNights();
  book.keep(night(1));
  book.keep(night(2, { route: ['metal'], sounds: ['a'] }));
  const grown = night(2, { route: ['metal', 'rock'], sounds: ['a', 'b'] });
  book.keep(grown);
  expect(book.past()).toEqual([grown, night(1)]);
});

it('keeps ten nights, and the loops of the last three', () => {
  const book = createNights();
  for (let seed = 1; seed <= 12; seed++) book.keep(night(seed));
  const past = book.past();
  expect(past.map(({ seed }) => seed)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
  expect(past.map(({ sounds }) => sounds.length)).toEqual([1, 1, 1, 0, 0, 0, 0, 0, 0, 0]);
  expect(past.at(-1)!.route).toEqual(['rock', 'cumbia']);
});

it.each(['', 'nonsense', 'null', '7', '"rock"', '{}', '[null, 7, "x", [], {"seed":"1"}]'])(
  'makes nothing of %j',
  (stored) => {
    getItem.mockReturnValue(stored);
    expect(createNights().past()).toEqual([]);
  },
);

it('drops what does not exist any more, and keeps the rest', () => {
  const stored = [{ seed: 1, route: ['polka', 'rock', 7], sounds: ['a', null] }, { seed: 2 }];
  getItem.mockReturnValue(JSON.stringify(stored));
  expect(createNights().past()).toEqual([
    { seed: 1, route: ['rock'], sounds: ['a'] },
    { seed: 2, route: [], sounds: [] },
  ]);
});

it('does without a browser that keeps nothing', () => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get: () => {
      throw new DOMException('blocked', 'SecurityError');
    },
  });
  const book = createNights();
  expect(() => book.keep(night(1))).not.toThrow();
  expect(book.past()).toEqual([]);
});
