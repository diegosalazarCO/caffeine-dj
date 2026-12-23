import { expect, it } from 'vitest';
import { gigabytes, licenceName, songs } from './words.ts';

it('counts songs as people write it', () => {
  expect([0, 1, 48, 5012].map(songs)).toEqual(['No songs', '1 song', '48 songs', '5,012 songs']);
});

it('rounds gigabytes', () => {
  expect([6.42e9, 40e9, 0].map(gigabytes)).toEqual(['6.4', '40', '0']);
});

it('names a licence without its version', () => {
  const names = ['CC0-1.0', 'CC-BY-4.0', 'CC-BY-NC-SA-3.0-US'].map(licenceName);
  expect(names).toEqual(['CC0', 'CC BY', 'CC BY-NC-SA']);
});
