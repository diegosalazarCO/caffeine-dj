import { expect, it } from 'vitest';
import { digitFor, keyCommand } from './keys.ts';

const press = (key: string, more: Partial<KeyboardEvent> = {}) =>
  keyCommand({ key, repeat: false, ...more } as KeyboardEvent);

it('knows the keys of the player, with caps lock too', () => {
  expect([' ', 'n', 'N', 'b', 'B', 'l', 'L'].map((key) => press(key))).toEqual([
    ...['play', 'mixNext', 'mixNext', 'build', 'build', 'again', 'again'],
  ]);
});

it('counts with the digits, and takes the 0 for the tenth', () => {
  expect(['1', '4', '9', '0'].map((key) => press(key))).toEqual([1, 4, 9, 10]);
  expect([1, 9, 10, 11].map(digitFor)).toEqual(['1', '9', '0', undefined]);
});

it('leaves everything else to the browser', () => {
  for (const key of ['10', 'Tab', 'Shift', 'Enter', 'ArrowLeft']) expect(press(key)).toBeNull();
  expect(press('n', { metaKey: true })).toBeNull();
  expect(press('b', { ctrlKey: true })).toBeNull();
  for (const key of [' ', 'n', 'l']) expect(press(key, { repeat: true })).toBeNull();
});
