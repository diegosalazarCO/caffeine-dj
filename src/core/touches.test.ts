import { describe, expect, it } from 'vitest';
import { steadyTrack } from './fake-tracks.ts';
import { seededRandom } from './lib/random.ts';
import { chooseTouch, touchOf, type TouchStyle } from './touches.ts';

const FOUR = { beatsPerBar: 4, feel: 'straight' } as const;

describe('a touch for a band that has no song', () => {
  it.each<[TouchStyle, number]>([
    ['throw', 1],
    ['stutter', 2],
    ['bassOut', 5],
    ['riser', 8],
  ])('%s lasts %i beats', (style, beats) => {
    expect(touchOf(style, FOUR)).toMatchObject({ style, beats });
  });

  it('throws the last beat into the echo, and lets it ring', () => {
    const { lanes } = touchOf('throw', FOUR);
    expect(lanes.midEcho).toEqual([
      [0, 0.6, 'step'],
      [1, 0, 'step'],
    ]);
    expect(lanes.echoFb).toEqual([[0, 0.45, 'step']]);
  });

  it('stutters in halves and quarters, or in thirds and sixths', () => {
    const rolls = (feel: 'straight' | 'triplet') =>
      touchOf('stutter', { beatsPerBar: 4, feel }).lanes.roll!.map(([, length]) => length);
    expect(rolls('straight')).toEqual([1 / 2, 1 / 4, 0]);
    expect(rolls('triplet')).toEqual([1 / 3, 1 / 6, 0]);
  });

  it('is the same one that a song gets', () => {
    const song = steadyTrack(120, { beatsPerBar: 3 });
    const seen = new Set<TouchStyle>();
    for (let seed = 0; seed < 40; seed++) {
      const touch = chooseTouch(song, null, seededRandom(seed));
      seen.add(touch.style);
      expect(touch).toEqual(touchOf(touch.style, { beatsPerBar: 3, feel: 'straight' }));
    }
    expect(seen.size).toBe(4);
  });
});
