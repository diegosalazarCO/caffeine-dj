import type { TrackProfile } from './track.ts';

/** From the calmest to the wildest, as the listener sees them. */
export const MOODS = ['chill', 'happy', 'deep', 'party', 'wild'] as const;
export type Mood = (typeof MOODS)[number];

/**
 * Sorts songs into moods. Songs are compared with each other, so that a library of nothing but metal has
 * its calm ones too. A song can be in several moods, and one that nobody has analysed is in none.
 */
export function sortByMood<T extends { readonly profile?: TrackProfile }>(
  songs: readonly T[],
): ReadonlyMap<Mood, readonly T[]> {
  // To be written: by loudness alone for now.
  const known = songs.filter(({ profile }) => profile);
  known.sort((a, b) => a.profile!.integratedLufs - b.profile!.integratedLufs);
  const share = known.length / MOODS.length;
  return new Map(
    MOODS.map((mood, i) => [mood, known.slice(Math.round(i * share), Math.round((i + 1) * share))]),
  );
}
