// Which beat suits a song. Not a label for the listener: a calm song may get the jazz drummer without being jazz.
import type { Sound, TrackAnalysis } from './track.ts';

export const GENRES = [
  'rock',
  'jazz',
  'urban',
  'cumbia',
  'hipHop',
  'house',
  'drumAndBass',
] as const;
export type Genre = (typeof GENRES)[number];

const NUMBERS = [
  'energy',
  'glad',
  'electronic',
  'hypnotic',
  'heavy',
  'mellow',
  'soulful',
  'indie',
] as const satisfies readonly (keyof Sound)[];

/**
 * The average of each genre: the numbers above, and the share of songs in which people keep the beat and not a machine.
 * That share is what tells cumbia (0.88) from reggaeton (0.06). From 664 songs of the owner's library whose genre is known
 * from the artist or the playlist. Of songs left out of the averages, it finds 91 % of the rock, 90 % of the cumbia, 87 %
 * of the house and 72 % of the urban ones, and 13 of only 18 for jazz. That was without the rule for rap below.
 */
const AVERAGES: Readonly<Record<Exclude<Genre, 'drumAndBass' | 'hipHop'>, readonly number[]>> = {
  rock: [0.72, 0.6, 0.29, 0.09, 0.94, 0.23, 0.16, 0.5, 0.65],
  urban: [0.61, 0.7, 0.54, 0.26, 0.3, 0.5, 0.76, 0.49, 0.06],
  cumbia: [0.72, 0.79, 0.17, 0.11, 0.35, 0.65, 0.89, 0.44, 0.88],
  house: [0.7, 0.78, 0.85, 0.5, 0.42, 0.29, 0.58, 0.31, 0.13],
  jazz: [0.33, 0.42, 0.38, 0.4, 0.34, 0.73, 0.77, 0.53, 0.39],
};
/** How far the songs of one genre lie apart in each of them, so that all count the same. */
const SPREAD = [0.18, 0.17, 0.24, 0.19, 0.21, 0.2, 0.18, 0.22, 0.4];

/** Electronic music from this tempo on is drum and bass: nobody dances house to it. */
const FAST_BPM = 155;

/**
 * Above this a song is hip hop. It has no average like the others, because one of its own missed most rap songs and took
 * many from reggaeton. Of 362 songs this finds 14 of the 19 rap songs and wrongly takes 5 of 98 urban, 2 of 60 rock, 1 of 45
 * cumbia and none of 50 house ones. The line was chosen on these songs, so expect less on others.
 */
const RAP = 0.85;

/** Null while nobody knows what the song sounds like. */
export function genreOf({ sound, grid }: Pick<TrackAnalysis, 'sound' | 'grid'>): Genre | null {
  if (!sound) return null;
  if ((sound.rap ?? 0) > RAP) return 'hipHop';
  const song = [...NUMBERS.map((name) => sound[name]), grid.beatsS && !grid.byMachine ? 1 : 0];
  const farFrom = (genre: keyof typeof AVERAGES) =>
    song.reduce((sum, value, i) => sum + ((value - AVERAGES[genre][i]!) / SPREAD[i]!) ** 2, 0);
  const genres = Object.keys(AVERAGES) as (keyof typeof AVERAGES)[];
  const nearest = genres.reduce((best, genre) => (farFrom(genre) < farFrom(best) ? genre : best));
  return nearest === 'house' && grid.bpm >= FAST_BPM ? 'drumAndBass' : nearest;
}
