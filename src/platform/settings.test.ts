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
    figure: 'crossed',
  } as const;
  createSettings().save(choices);
  expect(createSettings().load()).toEqual(choices);
});

it('knows whether the section was on, and what it put aside', () => {
  const aside = { moods: [MOOD], leftOut: ['For the kids'] };
  const wish = { moods: [], leftOut: ['Carols'], section: { on: true, aside } };
  createSettings().save({ wish });
  expect(createSettings().load()).toEqual({ wish });
});

it('knows which DJ played, and which remixes', () => {
  for (const chosen of [[], ['Remix - Carols', 'Remix - Metal']]) {
    const wish = { moods: [MOOD], leftOut: [], remixer: { on: true, chosen } };
    createSettings().save({ wish });
    expect(createSettings().load()).toEqual({ wish });
  }
});

it('takes the Selector for a choice only if somebody tapped it', () => {
  const wish = { moods: [], leftOut: [], remixer: { on: false, chosen: [] } };
  createSettings().save({ wish, hasChosenDj: true });
  expect(createSettings().load()).toEqual({ wish, hasChosenDj: true });
  createSettings().save({ wish, hasChosenDj: false });
  expect(createSettings().load()).toEqual(NOTHING);
});

it('knows which genres were locked in, and takes only those that there are', () => {
  for (const styles of [[], ['house', 'dembow']] as const) {
    const wish = { moods: [], leftOut: [], remixer: { on: true, chosen: [], styles } };
    createSettings().save({ wish });
    expect(createSettings().load()).toEqual({ wish });
  }
  for (const [styles, known] of [
    [
      ['dembow', 'a genre of last year', 7, 'house'],
      ['house', 'dembow'],
    ],
    [{ 0: 'house' }, undefined],
    ['house', undefined],
  ]) {
    getItem.mockReturnValue(JSON.stringify({ wish: { remixer: { on: true, styles } } }));
    expect(createSettings().load().wish!.remixer!.styles).toEqual(known);
  }
});

it.each([7, null, {}, { on: 'yes' }])('takes %j for no choice of DJ', (remixer) => {
  getItem.mockReturnValue(JSON.stringify({ wish: { remixer } }));
  expect(createSettings().load().wish).not.toHaveProperty('remixer');
});

it('keeps the DJ when the remixes cannot be read', () => {
  for (const chosen of [undefined, 'Remix - Carols', [7, null]]) {
    getItem.mockReturnValue(JSON.stringify({ wish: { remixer: { on: true, chosen } } }));
    expect(createSettings().load().wish!.remixer).toEqual({ on: true, chosen: [] });
  }
});

it.each([7, 'on', null, true, {}, { on: 1 }])('takes %j for no section', (section) => {
  getItem.mockReturnValue(JSON.stringify({ wish: { section } }));
  expect(createSettings().load().wish).not.toHaveProperty('section');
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
  const moods = ['a mood of last year', MOOD];
  const wish = { moods, leftOut: ['Party', 7], section: { on: false, aside: 7 } };
  getItem.mockReturnValue(JSON.stringify({ wish, leaving: 'end', style: 'scratch', volume: 11 }));
  expect(createSettings().load()).toEqual({
    wish: {
      moods: [MOOD],
      leftOut: ['Party'],
      section: { on: false, aside: { moods: [], leftOut: [] } },
    },
    leaving: 'end',
  });
});

it('lets the DJ choose for whoever was here before it could', () => {
  // Saved for everybody at the time, whether it had been chosen or not.
  getItem.mockReturnValue(JSON.stringify({ leaving: 'cooldown', preset: 'blend' }));
  expect(createSettings().load()).toEqual({ ...NOTHING, leaving: 'cooldown' });
});

it.each(['sweep', 'glitch'])('keeps a %s that was chosen before there was Auto', (preset) => {
  getItem.mockReturnValue(JSON.stringify({ leaving: 'end', preset }));
  const { load, save } = createSettings();
  expect(load()).toEqual({ ...NOTHING, leaving: 'end', preset });
  // From then on the new name counts.
  save({ preset: 'auto' });
  getItem.mockReturnValue(JSON.stringify({ preset, ...JSON.parse(setItem.mock.calls[0]![1]) }));
  expect(load().preset).toBe('auto');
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
