// The key: which of the 24 fits the notes of the whole song best.
import { mean, roundTo } from '../lib/stats.ts';
import type { MusicalKey } from '../track.ts';
import { NOTES, type Harmony } from './harmony.ts';

/**
 * How much of each note a song in some key has, from its home note up (Ibrahim Sha'ath, KeyFinder,
 * 2011, after listening tests by Krumhansl).
 */
const MAJOR = [6.6, 2.0, 3.5, 2.3, 4.6, 4.0, 2.5, 5.2, 2.4, 3.7, 2.3, 3.4];
const MINOR = [6.5, 2.7, 3.5, 5.4, 2.6, 3.5, 2.5, 5.2, 4.0, 2.7, 4.3, 3.2];
/** Below this likeness to the best key, from 0 to 1, there are no notes to speak of. */
const LEAST_FIT = 0.5;
/** Lead over the best key that would clash, at which that one is still as likely. */
const EVEN_ODDS = 0.05;

const KEYS = Array.from({ length: 24 }, (_, i) => {
  const minor = i >= NOTES;
  const home = i % NOTES;
  // Each hour on the wheel is a fifth up. A minor key shares its place with the major key three
  // semitones above it.
  const hour = ((((minor ? home + 3 : home) * 7) % NOTES) + 7) % NOTES;
  const profile = standardised(minor ? MINOR : MAJOR);
  return {
    hour,
    minor,
    weights: profile.map((_, note) => profile[(note - home + NOTES) % NOTES]!),
  };
});
type Key = (typeof KEYS)[number];

/** Left out when hardly any notes are heard. At a confidence of 0.5 it is as likely to clash as not. */
export function findKey(harmony: Harmony): MusicalKey | undefined {
  const usual = new Array<number>(NOTES).fill(0);
  for (const notes of [harmony.chord, harmony.bass])
    for (let i = 0; i < notes.length; i++) usual[i % NOTES]! += notes[i]!;
  const average = mean(usual);
  if (average === 0) return undefined;
  const surplus = usual.map((amount) => amount / average - 1);
  const spread = Math.hypot(...surplus);
  const ranked = KEYS.map((key) => ({ key, fit: product(key.weights, surplus) })).sort(
    (a, b) => b.fit - a.fit,
  );
  const [{ key, fit }] = ranked as [(typeof ranked)[number]];
  if (!(fit > LEAST_FIT * spread)) return undefined;
  const lead = fit - ranked.find((other) => !areNeighbours(key, other.key))!.fit;
  return {
    camelot: `${key.hour + 1}${key.minor ? 'A' : 'B'}`,
    confidence: roundTo(lead / (lead + EVEN_ODDS), 3),
  };
}

function areNeighbours(a: Key, b: Key): boolean {
  const steps = Math.abs(a.hour - b.hour);
  const distance = Math.min(steps, NOTES - steps);
  return distance === 0 || (distance === 1 && a.minor === b.minor);
}

/** With an average of 0 and a length of 1, so that a sum of products says how alike two are. */
function standardised(profile: readonly number[]): number[] {
  const average = mean(profile);
  const centred = profile.map((value) => value - average);
  const length = Math.hypot(...centred);
  return centred.map((value) => value / length);
}

function product(a: readonly number[], b: readonly number[]): number {
  return a.reduce((sum, value, i) => sum + value * b[i]!, 0);
}
