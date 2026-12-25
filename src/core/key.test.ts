import { expect, it } from 'vitest';
import { keysClash, tonicOf } from './key.ts';

const key = (camelot: string, confidence = 1) => ({ camelot, confidence });

it.each(['8A', '7A', '9A', '8B'])('mixes 8A with its neighbour %s', (camelot) => {
  expect(keysClash(key('8A'), key(camelot))).toBe(false);
});

it.each(['10A', '2A', '9B', '7B'])('hears 8A clash with %s', (camelot) => {
  expect(keysClash(key('8A'), key(camelot))).toBe(true);
});

it('closes the wheel between 12 and 1', () => {
  expect(keysClash(key('12B'), key('1B'))).toBe(false);
});

it('never blames a key it does not know', () => {
  expect(keysClash(undefined, key('2A'))).toBe(false);
  expect(keysClash(key('8A'), key('2A', 0.3))).toBe(false);
  expect(keysClash(key('8A'), key('13C'))).toBe(false);
});

it('knows the first note of a key, in semitones from C, and whether it is major', () => {
  const tonics = { '8B': 0, '8A': 9, '9B': 7, '7A': 2, '2A': 3, '12B': 4, '1A': 8 };
  for (const [camelot, tonic] of Object.entries(tonics))
    expect(tonicOf(key(camelot))).toEqual({ tonic, isMajor: camelot.endsWith('B') });
  expect(tonicOf(key('8A', 0.3))).toBe(null);
  expect(tonicOf(undefined)).toBe(null);
});
