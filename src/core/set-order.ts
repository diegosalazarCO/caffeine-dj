import { keysClash } from './key.ts';
import { matchTempo } from './tempo.ts';
import { hasClearBeat, type TrackProfile } from './track.ts';

interface Song {
  readonly profile?: TrackProfile;
}

/** Up to here nobody hears that a song is not at its own tempo. */
const COMFORTABLE_STRETCH = 0.06;
/** Two tracks this far apart in loudness are a full jump. Loudness stands in for energy. */
const ENERGY_RANGE_LU = 12;
/** How much of its chances a song loses at the most stretch that is comfortable, and by a full jump. */
const LOSS = { stretch: 0.5, jump: 0.8 };

export interface Choice<T> {
  /** The song before. */
  readonly after?: TrackProfile | undefined;
  /** Whether a song would remind the listener of one they just heard. */
  readonly isTooSoon: (song: T) => boolean;
  /** From 0 to 1, as Math.random. */
  readonly random: () => number;
}

/**
 * Index of the song to play next. One that overlaps well is as welcome as another, so that a night travels
 * through tempos and keys and no two are alike. Always the closest one would crawl through a big library.
 */
export function chooseNext<T extends Song>(
  songs: readonly T[],
  { after, isTooSoon, random }: Choice<T>,
): number {
  const chances = songs.map(({ profile }) => welcome(after, profile));
  const fresh = chances.map((chance, i) => (chance && isTooSoon(songs[i]!) ? 0 : chance));
  return draw(fresh, random) ?? draw(chances, random) ?? Math.floor(random() * songs.length);
}

/** Whether the second song can be laid over the first one without anybody noticing a trick. */
export function mixesWell(first: TrackProfile | undefined, second: TrackProfile | undefined) {
  return welcome(first, second) > 0;
}

/** From 0 for a song that does not mix well to 1 for a perfect fit. */
function welcome(live: TrackProfile | undefined, next: TrackProfile | undefined): number {
  if (!live || !next) return 0;
  const stretch = stretchBetween(live, next);
  if (stretch > COMFORTABLE_STRETCH || keysClash(live.key, next.key)) return 0;
  return (
    (1 - (LOSS.stretch * stretch) / COMFORTABLE_STRETCH) * (1 - LOSS.jump * jumpBetween(live, next))
  );
}

/** Infinity when the two cannot be heard together. */
function stretchBetween(live: TrackProfile, next: TrackProfile): number {
  if (live.grid.beatsPerBar !== next.grid.beatsPerBar) return Infinity;
  if (!hasClearBeat(live) || !hasClearBeat(next)) return Infinity;
  const match = matchTempo(live.grid.bpm, next.grid.bpm);
  return match ? Math.abs(match.rate - 1) : Infinity;
}

function jumpBetween(live: TrackProfile, next: TrackProfile): number {
  return Math.min(1, Math.abs(live.integratedLufs - next.integratedLufs) / ENERGY_RANGE_LU);
}

/** An index, as often as its share of all chances, or null when there are none. */
function draw(chances: readonly number[], random: () => number): number | null {
  let left = random() * chances.reduce((sum, chance) => sum + chance, 0);
  let last: number | null = null;
  for (let i = 0; i < chances.length; i++) {
    if (!chances[i]) continue;
    last = i;
    left -= chances[i]!;
    if (left < 0) break;
  }
  return last;
}
