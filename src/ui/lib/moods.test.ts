import { expect, it } from 'vitest';
import { SECTION } from '../../core/wish.ts';
import { chosenTiles, toggled } from './moods.ts';

it('adds a mood and takes it out again, in the order of the tiles', () => {
  expect(toggled([], 'party')).toEqual(['party']);
  expect(toggled(['party'], 'hacker')).toEqual(['hacker', 'party']);
  expect(toggled(['hacker', 'party'], 'hacker')).toEqual(['party']);
});

it('names what is chosen, the section first, and only while it is there', () => {
  const labels = (section: Parameters<typeof chosenTiles>[0]['section']) => {
    const wish = { moods: ['party'] as const, leftOut: [] };
    return chosenTiles({ section, wish }).map(({ label }) => label);
  };
  expect(labels({ on: true, songs: 3 })).toEqual([SECTION.label, 'Party']);
  expect(labels({ on: false, songs: 3 })).toEqual(['Party']);
  expect(labels(null)).toEqual(['Party']);
});
