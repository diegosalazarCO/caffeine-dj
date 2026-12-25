import { quantile } from './lib/stats.ts';
import type { TrackProfile } from './profile.ts';
import type { Sound } from './track.ts';

/** The tiles, in the order in which the listener sees them. */
export const MOODS = [
  'hacker', // dark, hypnotic, electronic
  'underground', // deep and gritty
  'heavy', // loud and hard
  'training', // full and busy, whatever the tempo
  'party', // makes everybody dance
  'sunny', // bright and in a good mood
  'indie', // guitars and voices, off the beaten track
  'melancholic', // sad and beautiful
  'late', // slow and warm, for the end of the night
  'chill', // calm
] as const;
export type Mood = (typeof MOODS)[number];

/** Whether it is rap says nothing about a mood. */
type Trait = Exclude<keyof Sound, 'rap'>;
type Recipe = Partial<Record<Trait, 0 | 1>>;

/** The perfect song for each mood. What a recipe leaves out does not matter for it. */
const RECIPES: Record<Mood, Recipe> = {
  hacker: { electronic: 1, hypnotic: 1, glad: 0 },
  underground: { electronic: 1, heavy: 1, glad: 0 },
  heavy: { heavy: 1, mellow: 0 },
  training: { energy: 1, mellow: 0, indie: 0 },
  party: { glad: 1, energy: 1, heavy: 0 },
  sunny: { glad: 1, hypnotic: 0, heavy: 0 },
  indie: { indie: 1 },
  melancholic: { glad: 0, energy: 0, mellow: 1, soulful: 0 },
  late: { mellow: 1, soulful: 1 },
  chill: { energy: 0, mellow: 1, heavy: 0 },
};
const WISHES = MOODS.map((mood) => Object.entries(RECIPES[mood]) as [Trait, 0 | 1][]);

/** How a set of songs is shared out between the moods. */
export interface Sharing {
  /** A mood plays the best of the songs for it, about this share, so that metal does not fill a metal library. */
  readonly share: number;
  readonly mostMoods: number;
}
/** For whatever somebody has collected. */
const LIBRARY: Sharing = { share: 0.15, mostMoods: 3 };
/** For a few songs that were chosen for their moods. Of so few no song may be missing where it fits. */
export const CHOSEN_SET: Sharing = { share: 1, mostMoods: MOODS.length };
/** Nothing that fits less well, unless it fits nowhere better: a small Sunny is better than a wrong one. */
const GOOD_FIT = 0.65;

/**
 * The songs of each mood, in the order given. A song is in one to `mostMoods` moods: a song that is good enough for
 * none goes where it fits best. Songs without a sound yet are in none.
 */
export function sortByMood<T extends { readonly profile?: TrackProfile }>(
  songs: readonly T[],
  { share, mostMoods }: Sharing = LIBRARY,
): ReadonlyMap<Mood, readonly T[]> {
  const known = songs.filter(({ profile }) => profile?.sound);
  const fits = known.map(({ profile }) => MOODS.map((_, mood) => fitOf(profile!.sound!, mood)));
  const bars = MOODS.map((_, mood) => {
    const best = quantile(
      fits.map((of) => of[mood]!),
      1 - share,
    );
    return Math.max(GOOD_FIT, best);
  });
  const tiles = MOODS.map((): T[] => []);
  known.forEach((song, i) => {
    for (const mood of moodsOf(fits[i]!, bars, mostMoods)) tiles[mood]!.push(song);
  });
  return new Map(MOODS.map((mood, i) => [mood, tiles[i]!]));
}

/** The best moods for one song, by number. Of two that fit equally well, the first in MOODS. */
function moodsOf(fits: readonly number[], bars: readonly number[], most: number): number[] {
  const best = fits.map((_, mood) => mood).sort((a, b) => fits[b]! - fits[a]!);
  const good = best.filter((mood) => fits[mood]! >= bars[mood]!);
  return good.length ? good.slice(0, most) : best.slice(0, 1);
}

/** How near a song is to the perfect one for a mood: 1 is perfect, 0 the opposite. */
function fitOf(sound: Sound, mood: number): number {
  const wishes = WISHES[mood]!;
  const misses = wishes.reduce((sum, [number, wish]) => sum + Math.abs(wish - sound[number]), 0);
  return 1 - misses / wishes.length;
}
