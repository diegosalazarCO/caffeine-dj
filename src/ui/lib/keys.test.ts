import { expect, it } from 'vitest';
import { keyCommand } from './keys.ts';

const press = (key: string, more: Partial<KeyboardEvent> = {}) =>
  keyCommand({ key, repeat: false, ...more } as KeyboardEvent);

it('knows the keys of the player, with caps lock too', () => {
  expect([' ', 'n', 'N', 'b', 'B'].map((key) => press(key))).toEqual([
    ...['play', 'mixNext', 'mixNext', 'build', 'build'],
  ]);
  expect(['1', '2', '3', '4'].map((key) => press(key))).toEqual([
    ...['auto', 'blend', 'sweep', 'glitch'],
  ]);
});

it('leaves everything else to the browser', () => {
  for (const key of ['0', '5', 'Tab', 'Shift', 'Enter', 'ArrowLeft']) expect(press(key)).toBeNull();
  expect(press('n', { metaKey: true })).toBeNull();
  expect(press('b', { ctrlKey: true })).toBeNull();
  expect(press(' ', { repeat: true })).toBeNull();
});
