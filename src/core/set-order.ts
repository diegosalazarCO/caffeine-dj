import { keysClash } from './key.ts';
import { asShare } from './lib/share.ts';
import type { TrackProfile } from './profile.ts';
import { matchTempo, MAX_STRETCH } from './tempo.ts';
import { hasClearBeat } from './track.ts';

interface Song {
  readonly profile?: TrackProfile;
}

export interface Choice<T> {
  /** The songs before, the latest last. Undefined for one that nobody has analysed. */
  readonly before: readonly (TrackProfile | undefined)[];
  /** How many songs come before it in the whole set, which is where it falls in a wave of energy. */
  readonly turn: number;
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
/** How much of its chances a good neighbour loses at that stretch. */
const STRETCH_LOSS = 0.5;
/** So many songs stay in one genre. Then a coin decides about each one more, which makes four on average. */
const STAY = { songs: 3, chance: 0.5 };
/** Energy rises for the first half of so many songs and falls for the second. That is a bit less than an hour. */
const WAVE_SONGS = 16;
/** So much more or less energy halves the chances of a song: a step along the wave, and one against it. */
const STEP = { along: 0.1, against: 0.025 };
/** What is wrong with a song that can overlap, but not well. Of the stretch only what is heard counts. */
const COST = { fullStretch: 3, keyClash: 1, sameArtist: 2 };
/** Among so many there is always a good one, and a phone does not stutter. */
const MOST_COMPARED = 1000;
/** So many songs are compared, each with so many others, to find one from which the set can go on. */
const START = { songs: 12, others: 100 };

/**
 * The song to play next, from at least one. A set is a journey: a few songs of one genre, then another one, while
 * the energy rises and falls. Within that every song that overlaps well is about as welcome, so that a night travels
 * through tempos and keys and no two are alike: always the closest one would crawl through a big library, and in the
 * same way every time.
 */
export function chooseNext<T extends Song>(songs: readonly T[], choice: Choice<T>): T {
  const { before, random } = choice;
  const some = sample(songs, MOST_COMPARED, random);
  const live = before.at(-1);
  if (!live) return anySong(some, choice);
  return (
    goodNeighbour(some, live, choice) ?? leastBad(some, live, choice) ?? newStart(some, choice)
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

/** Of the genre whose turn it is, if there is one that fits. */
function goodNeighbour<T extends Song>(
  songs: readonly T[],
  live: TrackProfile,
  choice: Choice<T>,
): T | null {
  const { restOf, chanceOf, random, turn } = choice;
  const rested = mostRested(songs, restOf);
  const stays = staysInGenre(live, choice);
  const wanted = rested.filter(({ profile }) => (profile?.genre === live.genre) === stays);
  const chance = (song: T) =>
    welcome(live, song.profile) * ease(live, song.profile, turn) * chanceOf(song);
  return draw(wanted, chance, random) ?? draw(rested, chance, random);
}

/** Songs that nobody has listened to count as a genre of their own. */
function staysInGenre<T>({ genre }: TrackProfile, { before, random }: Choice<T>): boolean {
  const songs = before.length - 1 - before.findLastIndex((song) => song?.genre !== genre);
  return songs < STAY.songs || random() < STAY.chance;
}

/** From 0 to 1: how gentle the step in energy is, and whether it goes the way of the wave. */
function ease(live: TrackProfile, next: TrackProfile | undefined, turn: number): number {
  if (!live.sound || !next?.sound) return 1;
  const step = next.sound.energy - live.sound.energy;
  const rises = turn % WAVE_SONGS < WAVE_SONGS / 2;
  return 0.5 ** (Math.abs(step) / (step > 0 === rises ? STEP.along : STEP.against));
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
  return 1 - (STRETCH_LOSS * stretch) / COMFORTABLE_STRETCH;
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
