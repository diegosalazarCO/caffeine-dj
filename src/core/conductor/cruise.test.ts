import { expect, it } from 'vitest';
import { SOUNDS, steadyTrack } from '../fake-tracks.ts';
import type { TrackAnalysis } from '../track.ts';
import { bandGenres } from './cruise.ts';
import { cruisingOn } from './fake-state.ts';
import type { SetOptions } from './state.ts';

const rock = steadyTrack(120, { sound: SOUNDS.rock });
const house = steadyTrack(124, { sound: SOUNDS.house });

const genresBefore = (analysis: TrackAnalysis, options: SetOptions = {}) =>
  bandGenres(cruisingOn(rock, { ...options, next: { status: 'ready', deck: 'B', analysis } }));

it('knows between which genres the band may lead, as soon as the next song is there', () => {
  expect(bandGenres(cruisingOn(rock))).toEqual([]);
  // Whichever style was drawn first, there may be no room for it.
  for (let seed = 0; seed < 20; seed++)
    expect(genresBefore(house, { seed })).toEqual(['rock', 'house']);
});

it('knows of the band also where it only comes if the two songs fit in no other way', () => {
  // Inside one genre it is the last resort. Mix Next asks for it without a word before.
  expect(genresBefore(steadyTrack(95, { sound: SOUNDS.rock }))).toEqual(['rock']);
  // Nobody has heard the second one, and it gets the band of the first.
  expect(genresBefore(steadyTrack(124))).toEqual(['rock']);
});

it('expects no band soon after the last one, or when the listener chose a style', () => {
  expect(genresBefore(house, { played: ['blend', 'bridge'] })).toEqual([]);
  expect(genresBefore(rock, { played: ['bridge'] })).toEqual([]);
  expect(genresBefore(house, { preset: 'sweep' })).toEqual([]);
});
