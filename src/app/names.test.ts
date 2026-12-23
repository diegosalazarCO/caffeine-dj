import { describe, expect, it } from 'vitest';
import { artistsIn, nameOf } from './names.ts';

const name = (title: string, artist?: string) =>
  nameOf({ id: 'x', title, ...(artist !== undefined && { artist }) });

describe('two videos', () => {
  it.each([
    ['Déjà Vu', 'Beyoncé', 'deja vu', 'BEYONCE'],
    ["Don't Stop", 'The Band', 'Dont Stop!', 'The Band'],
    ['Song', 'A, B', 'Song', 'A & B'],
  ])('are one song: %j by %j, and %j by %j', (title, artist, otherTitle, otherArtist) => {
    expect(name(title, artist)).toBe(name(otherTitle, otherArtist));
  });

  it.each([
    ['Song', 'A', 'Song (Live)', 'A'],
    ['Song', 'A', 'Song - Remix', 'A'],
    ['Song', 'A', 'Song', 'B'],
    ['B C', 'A', 'C', 'A B'],
  ])('are two songs: %j by %j, and %j by %j', (title, artist, otherTitle, otherArtist) => {
    expect(name(title, artist)).not.toBe(name(otherTitle, otherArtist));
  });

  it('cannot be compared without an artist or a word in the title', () => {
    expect(name('Intro')).toBeNull();
    expect(name('Intro', ' - ')).toBeNull();
    expect(name('???', 'A')).toBeNull();
  });
});

it.each([
  ['A, B & C', ['a', 'b', 'c']],
  ['Beyoncé feat. Jay-Z', ['beyonce', 'jay z']],
  ['A ft B / C', ['a', 'b', 'c']],
  ['A FEAT. B', ['a', 'b']],
  ['Skrillex x Diplo', ['skrillex', 'diplo']],
  ['Malcolm X', ['malcolm x']],
  ['Andy Stott', ['andy stott']],
  ['', []],
  [undefined, []],
])('finds the artists in %j', (field, artists) => {
  expect(artistsIn(field)).toEqual(artists);
});
