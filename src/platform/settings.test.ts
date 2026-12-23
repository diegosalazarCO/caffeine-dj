import { beforeEach, expect, it, vi } from 'vitest';
import { createSettings } from './settings.ts';

const setItem = vi.fn<(key: string, value: string) => void>();
const getItem = vi.fn<(key: string) => string | null>();

beforeEach(() => {
  const stored = new Map<string, string>();
  setItem.mockReset().mockImplementation((key, value) => void stored.set(key, value));
  getItem.mockReset().mockImplementation((key) => stored.get(key) ?? null);
  vi.stubGlobal('localStorage', { getItem, setItem });
});

it('has nothing to say on the first visit', () => {
  expect(createSettings().load()).toEqual({});
});

it.each([
  { mixOrder: false, leaving: 'cooldown', preset: 'glitch' },
  { mixOrder: undefined, leaving: 'end', preset: 'blend' },
] as const)('finds what was chosen on the next visit: %o', (choices) => {
  createSettings().save(choices);
  expect(createSettings().load()).toEqual(choices);
});

it('writes only what is new', () => {
  const { save } = createSettings();
  for (let tick = 0; tick < 3; tick++) save({ leaving: 'end', preset: 'blend' });
  save({ leaving: 'end', preset: 'sweep' });
  expect(setItem).toHaveBeenCalledTimes(2);
});

it.each(['', 'nonsense', 'null', '7', '"end"', '[]'])('makes nothing of %j', (stored) => {
  getItem.mockReturnValue(stored);
  expect(createSettings().load()).toEqual({});
});

it('drops a choice that does not exist, and keeps the others', () => {
  getItem.mockReturnValue('{"mixOrder":"yes","leaving":"end","preset":"scratch","volume":11}');
  expect(createSettings().load()).toEqual({ leaving: 'end' });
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
  expect(load()).toEqual({});
});
