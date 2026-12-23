import { expect, it } from 'vitest';
import { gigabytes, songs } from './words.ts';

it('counts songs as people write it', () => {
  expect([0, 1, 48, 5012].map(songs)).toEqual(['No songs', '1 song', '48 songs', '5,012 songs']);
});

it('rounds gigabytes', () => {
  expect([6.42e9, 40e9, 0].map(gigabytes)).toEqual(['6.4', '40', '0']);
});
