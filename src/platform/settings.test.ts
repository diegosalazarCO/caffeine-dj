import { beforeEach, expect, it, vi } from 'vitest';
import { MOODS } from '../core/mood.ts';
import { createSettings } from './settings.ts';

const NOTHING = { wish: { moods: [], leftOut: [] } };
const [MOOD] = MOODS;

const setItem = vi.fn<(key: string, value: string) => void>();
const getItem = vi.fn<(key: string) => string | null>();

beforeEach(() => {
  const stored = new Map<string, string>();
  setItem.mockReset().mockImplementation((key, value) => void stored.set(key, value));
  getItem.mockReset().mockImplementation((key) => stored.get(key) ?? null);
  vi.stubGlobal('localStorage', { getItem, setItem });
});

it('has nothing to say on the first visit', () => {
  expect(createSettings().load()).toEqual(NOTHING);
});

it('finds what was chosen on the next visit', () => {
  const choices = {
    wish: { moods: [MOOD], leftOut: ['For the kids'] },
    leaving: 'cooldown',
    preset: 'glitch',
  } as const;
  createSettings().save(choices);
  expect(createSettings().load()).toEqual(choices);
});

it('writes only what is new', () => {
  const { save } = createSettings();
  for (let tick = 0; tick < 3; tick++) save({ leaving: 'end', preset: 'blend' });
  save({ leaving: 'end', preset: 'sweep' });
  expect(setItem).toHaveBeenCalledTimes(2);
});

it.each(['', 'nonsense', 'null', '7', '"end"', '[]', '{"wish":7}', '{"wish":{"moods":"x"}}'])(
  'makes nothing of %j',
  (stored) => {
    getItem.mockReturnValue(stored);
    expect(createSettings().load()).toEqual(NOTHING);
  },
);

it('drops what does not exist any more, and keeps the rest', () => {
  const wish = { moods: ['a mood of last year', MOOD], leftOut: ['Party', 7] };
  getItem.mockReturnValue(JSON.stringify({ wish, leaving: 'end', preset: 'scratch', volume: 11 }));
  expect(createSettings().load()).toEqual({
    wish: { moods: [MOOD], leftOut: ['Party'] },
    leaving: 'end',
  });
});

it('does without a browser that keeps nothing', () => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get: () => {
      throw new DOMException('blocked', 'SecurityError');
    },
  });
  const { load, save } = createSettings();
  expect(() => save({ preset: 'sweep' })).not.toThrow();
  expect(load()).toEqual(NOTHING);
});
