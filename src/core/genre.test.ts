import { expect, it } from 'vitest';
import { SOUNDS, steadyTrack } from './fake-tracks.ts';
import { genreOf } from './genre.ts';
import { profileOf } from './profile.ts';

it('gives each kind of song its beat', () => {
  for (const [genre, sound] of Object.entries(SOUNDS))
    expect(genreOf(steadyTrack(120, { sound }))).toBe(genre);
  expect(genreOf(steadyTrack(174, { sound: SOUNDS.house }))).toBe('drumAndBass');
  expect(genreOf(steadyTrack(174, { sound: SOUNDS.rock }))).toBe('rock');
});

it('tells cumbia from reggaeton by who keeps the beat, people or a machine', () => {
  const sound = {
    ...{ energy: 0.7, glad: 0.75, electronic: 0.35, hypnotic: 0.2 },
    ...{ heavy: 0.32, mellow: 0.55, soulful: 0.83, indie: 0.45 },
  };
  expect(genreOf(steadyTrack(95, { sound }))).toBe('urban');
  const played = steadyTrack(95, { sound, beatsS: [0, 0.63] });
  // A phone gets no beat map, but it gets the answer.
  expect(profileOf(played).genre).toBe('cumbia');
  // A machine with a cut in it needs a map too.
  expect(genreOf({ sound, grid: { ...played.grid, byMachine: true } })).toBe('urban');
});

it('tells rap from pop by what the listening model hears, whatever else the song is like', () => {
  for (const sound of [SOUNDS.rock, SOUNDS.house]) {
    const genreWith = (rap?: number) =>
      genreOf(steadyTrack(90, { sound: { ...sound, ...(rap !== undefined && { rap }) } }));
    expect(genreWith(0.9)).toBe('hipHop');
    expect(genreWith(0.8)).toBe(genreWith());
    expect(genreWith()).not.toBe('hipHop');
  }
});

it('does not guess about a song that nobody has listened to', () => {
  expect(genreOf(steadyTrack(120))).toBe(null);
});
