import { expect, it } from 'vitest';
import { toggled } from './moods.ts';

it('adds a mood and takes it out again, in the order of the tiles', () => {
  expect(toggled([], 'party')).toEqual(['party']);
  expect(toggled(['party'], 'hacker')).toEqual(['hacker', 'party']);
  expect(toggled(['hacker', 'party'], 'hacker')).toEqual(['party']);
});
