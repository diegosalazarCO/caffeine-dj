import { expect, it } from 'vitest';
import { isSame } from './same.ts';

const crate = () => ({
  name: 'Party',
  playlistUrl: undefined,
  tracks: [
    { id: 'a', profile: { bpm: 120 } },
    { id: 'b', profile: null },
  ],
});

it('finds two copies the same, however deep they are', () => {
  expect(isSame(crate(), crate())).toBe(true);
  expect(isSame([], [])).toBe(true);
  expect(isSame(null, null)).toBe(true);
});

it.each([
  ['a value deep inside', { ...crate(), tracks: [{ id: 'a', profile: { bpm: 121 } }] }],
  ['an entry more', { ...crate(), tracks: [...crate().tracks, { id: 'c', profile: null }] }],
  ['another order', { ...crate(), tracks: crate().tracks.toReversed() }],
  ['a key that is missing', { name: 'Party', tracks: crate().tracks }],
  ['another key without a value', { name: 'Party', cover: undefined, tracks: crate().tracks }],
  ['nothing at all', null],
])('sees %s', (_, other) => {
  expect(isSame(crate(), other)).toBe(false);
  expect(isSame(other, crate())).toBe(false);
});
