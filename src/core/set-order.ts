import { keysClash } from './key.ts';
import { asShare } from './lib/share.ts';
import { matchTempo, MAX_STRETCH } from './tempo.ts';
import { hasClearBeat, type TrackProfile } from './track.ts';

interface Song {
  readonly profile?: TrackProfile;
}

export interface Choice<T> {
  /** The song before. Left out when there is none, or nobody has analysed it. */
  readonly after?: TrackProfile | undefined;
  /** How long its artist was not heard: from 0 for the song before to 1 for long enough. */
  readonly restOf: (song: T) => number;
  /** How much more often than others it has to come: 1 for most. */
  readonly chanceOf: (song: T) => number;
  /** From 0 to 1, as Math.random. */
  readonly random: () => number;
}

/** Up to here nobody hears that a song is not at its own tempo. */
const COMFORTABLE_STRETCH = 0.06;
/** From there to the most that is allowed. */
const AUDIBLE_STRETCH = MAX_STRETCH - COMFORTABLE_STRETCH;
/** Two songs this far apart in loudness are a full jump. Loudness stands in for energy. */
const ENERGY_RANGE_LU = 12;
/** How much of its chances a good neighbour loses at the most comfortable stretch, and by a full jump. */
const LOSS = { stretch: 0.5, jump: 0.8 };
/** What is wrong with a song that can overlap, but not well. Of the stretch only what is heard counts. */
const COST = { fullStretch: 3, keyClash: 1, fullJump: 0.5, sameArtist: 2 };
/** Among so many there is always a good one, and a phone does not stutter. */
const MOST_COMPARED = 1000;
/** So many songs are compared, each with so many others, to find one from which the set can go on. */
const START = { songs: 12, others: 100 };

/**
 * The song to play next, from at least one. Every song that overlaps well is about as welcome, so that a
 * night travels through tempos and keys and no two are alike: always the closest one would crawl through a
 * big library, and in the same way every time.
 */
export function chooseNext<T extends Song>(songs: readonly T[], choice: Choice<T>): T {
  const { after, random } = choice;
  const some = sample(songs, MOST_COMPARED, random);
  if (!after) return anySong(some, choice);
  return (
    goodNeighbour(some, after, choice) ?? leastBad(some, after, choice) ?? newStart(some, choice)
  );
}

/** Whether the second song can be laid over the first one without anybody noticing a trick. */
export function mixesWell(first: TrackProfile | undefined, second: TrackProfile | undefined) {
  return welcome(first, second) > 0;
}

/** At random, and one that has been analysed if there is any, since the next one can follow that. */
function anySong<T extends Song>(songs: readonly T[], { restOf, chanceOf, random }: Choice<T>): T {
  const rested = mostRested(songs, restOf);
  const known = rested.filter(({ profile }) => profile);
  return draw(known.length ? known : rested, chanceOf, random)!;
}

function goodNeighbour<T extends Song>(
  songs: readonly T[],
  live: TrackProfile,
  { restOf, chanceOf, random }: Choice<T>,
): T | null {
  const chance = (song: T) => welcome(live, song.profile) * chanceOf(song);
  return draw(mostRested(songs, restOf), chance, random);
}

function mostRested<T>(songs: readonly T[], restOf: (song: T) => number): readonly T[] {
  const rests = songs.map(restOf);
  const most = rests.reduce((a, b) => Math.max(a, b));
  return songs.filter((_, i) => rests[i] === most);
}

/** From 0 for a song that does not mix well to 1 for a perfect fit. */
function welcome(live: TrackProfile | undefined, next: TrackProfile | undefined): number {
  if (!live || !next) return 0;
  const stretch = stretchBetween(live, next);
  if (stretch > COMFORTABLE_STRETCH || keysClash(live.key, next.key)) return 0;
  const lost = (LOSS.stretch * stretch) / COMFORTABLE_STRETCH;
  return (1 - lost) * (1 - LOSS.jump * jumpBetween(live, next));
}

/** Of those that can overlap at all: even in a clashing key that is better than a cut. */
function leastBad<T extends Song>(
  songs: readonly T[],
  live: TrackProfile,
  { restOf }: Choice<T>,
): T | null {
  let best: T | null = null;
  let lowest = Infinity;
  for (const song of songs) {
    const stretch = song.profile ? stretchBetween(live, song.profile) : Infinity;
    if (stretch === Infinity) continue;
    let cost = COST.fullStretch * asShare((stretch - COMFORTABLE_STRETCH) / AUDIBLE_STRETCH);
    cost += COST.fullJump * jumpBetween(live, song.profile!);
    if (keysClash(live.key, song.profile!.key)) cost += COST.keyClash;
    cost += COST.sameArtist * (1 - restOf(song));
    if (cost < lowest) [best, lowest] = [song, cost];
  }
  return best;
}

/** The beat stops here whatever comes next, so this is the time to go where many others can follow. */
function newStart<T extends Song>(songs: readonly T[], { restOf, random }: Choice<T>): T {
  const others = sample(songs, START.others, random);
  let best = songs[0]!;
  let most = -1;
  for (const song of sample(songs, START.songs, random)) {
    const followers = others.filter(({ profile }) => mixesWell(song.profile, profile)).length;
    const score = (1 + followers) * restOf(song);
    if (score > most) [best, most] = [song, score];
  }
  return best;
}

/** Up to `count` of them at equal distances, from anywhere on. */
function sample<T>(songs: readonly T[], count: number, random: () => number): T[] {
  const { length } = songs;
  const from = random() * length;
  const step = Math.max(1, length / count);
  return Array.from(
    { length: Math.min(length, count) },
    (_, i) => songs[Math.floor((from + i * step) % length)]!,
  );
}

/** One of them, as often as its share of all chances, or null when there are none. */
function draw<T>(songs: readonly T[], chanceOf: (song: T) => number, random: () => number) {
  const chances = songs.map(chanceOf);
  let left = random() * chances.reduce((sum, chance) => sum + chance, 0);
  let last: T | null = null;
  for (const [i, song] of songs.entries()) {
    if (!chances[i]) continue;
    last = song;
    left -= chances[i]!;
    if (left < 0) break;
  }
  return last;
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
