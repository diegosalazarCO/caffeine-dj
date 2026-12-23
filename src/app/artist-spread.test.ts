import { describe, expect, it } from 'vitest';
import type { Track } from '../core/ports.ts';
import { ArtistSpread } from './artist-spread.ts';

const by = (artist: string, i = 0): Track => ({ id: `${artist} ${i}`, title: 'Song', artist });
const times = (count: number, artist: string) =>
  Array.from({ length: count }, (_, i) => by(artist, i));
/** Forty songs: ten by one band, five by another one, and one each by 25 more. */
const songs = [
  ...times(10, 'Big'),
  ...times(5, 'Middle'),
  ...times(25, 'x').map((_, i) => by(`${i}`)),
];

function spreadOf(tracks: readonly Track[]) {
  const spread = new ArtistSpread();
  spread.begin(tracks);
  return spread;
}

describe('an artist', () => {
  it('rests for three quarters of the songs to the next one, and for eight at the most', () => {
    const { restOf } = spreadOf(songs).after([by('0'), by('Middle'), by('Big'), by('1')]);
    // One song in four, so a rest of three. One came since.
    expect(restOf(by('Big'))).toBeCloseTo(1 / 3);
    // One in eight, so a rest of six. Two came since.
    expect(restOf(by('Middle'))).toBeCloseTo(2 / 6);
    expect(restOf(by('0'))).toBeCloseTo(3 / 8);
    expect(restOf(by('1'))).toBe(0);
    expect(restOf(by('2'))).toBe(1);
  });

  it('has the more chances after that the more songs there are to come', () => {
    const { chanceOf } = spreadOf(songs).after([]);
    expect(chanceOf(by('Big'))).toBeCloseTo(4 / (4 - 3));
    expect(chanceOf(by('Middle'))).toBeCloseTo(8 / (8 - 6));
    expect(chanceOf(by('0'))).toBeCloseTo(40 / (40 - 8));
  });

  it('counts with every name in the field', () => {
    const { restOf, chanceOf } = spreadOf(songs).after([by('BIG & 3'), by('4')]);
    expect(restOf(by('Somebody feat. Big'))).toBeCloseTo(1 / 3);
    expect(chanceOf(by('Big, 5'))).toBeCloseTo(4);
  });

  it('is counted anew for other songs, and need not rest when there is nobody else', () => {
    const spread = spreadOf(songs);
    spread.begin(times(3, 'Big'));
    const alone = spread.after([by('Big')]);
    expect([alone.restOf(by('Big')), alone.chanceOf(by('Big'))]).toEqual([1, 1]);
  });
});
