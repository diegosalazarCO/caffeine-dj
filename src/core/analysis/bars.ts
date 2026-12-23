// Which beat is the one, and how many there are to a bar.
import { mean } from '../lib/stats.ts';
import type { BeatsPerBar } from '../track.ts';
import { harmonyFrameAt, NOTES, type Harmony } from './harmony.ts';
import { BANDS, frameAt, type Hearing } from './hearing.ts';
import type { Onsets } from './onsets.ts';
import { averages, likeness, sumOf } from './rows.ts';

/** What happens at every beat and halfway to the next. A pulse can be found on the off-beats. */
export interface HalfBeats {
  readonly timesS: readonly number[];
  readonly clues: Clues;
}

interface Clues {
  /** How hard the strokes are. */
  readonly kick: Float64Array;
  readonly snare: Float64Array;
  /** Whether anything starts. */
  readonly any: Float64Array;
  /** How much the notes of the last two beats, or the last one, differ from the next. */
  readonly chord: Float64Array;
  readonly quickChord: Float64Array;
  readonly bass: Float64Array;
  /** How much the sound differs from four beats to the next four, and how much of that is new. */
  readonly change: Float64Array;
  readonly entry: Float64Array;
}

export interface Senses {
  readonly heard: Hearing;
  readonly onsets: Onsets;
  readonly harmony: Harmony;
}

export function halfBeatsOf(beatsS: readonly number[], senses: Senses): HalfBeats {
  const { heard, onsets, harmony } = senses;
  const timesS = beatsS.flatMap((atS, i) => (i === 0 ? [atS] : [(beatsS[i - 1]! + atS) / 2, atS]));
  const frames = timesS.map(frameAt);
  const strokes = (curve: Float64Array) =>
    Float64Array.from(frames, (frame) =>
      Math.max(...[-2, -1, 0, 1, 2].map((near) => curve[frame + near] ?? 0)),
    );
  const turns = (notes: Float32Array, reach: number) => {
    const played = averages(notes, NOTES, timesS.map(harmonyFrameAt));
    return Float64Array.from(
      timesS,
      (_, i) =>
        1 - likeness(sumOf(played, NOTES, i - reach, i), sumOf(played, NOTES, i, i + reach)),
    );
  };
  return {
    timesS,
    clues: {
      kick: strokes(onsets.kick),
      snare: strokes(onsets.snare),
      any: strokes(onsets.all),
      chord: turns(harmony.chord, 4),
      quickChord: turns(harmony.chord, 2),
      bass: turns(harmony.bass, 2),
      ...newSounds(averages(heard.levels, BANDS, frames)),
    },
  };
}

/** Sections begin on a first beat. Cubed, so that a new section counts and small changes do not. */
function newSounds(sound: Float64Array): Pick<Clues, 'change' | 'entry'> {
  const count = sound.length / BANDS;
  const change = new Float64Array(count);
  const entry = new Float64Array(count);
  // The start and the end of the song are the largest changes, and say nothing about bars.
  for (let i = 8; i < count - 8; i++) {
    const before = sumOf(sound, BANDS, i - 8, i);
    const after = sumOf(sound, BANDS, i, i + 8);
    const differences = after.map((level, band) => (level - before[band]!) / 8);
    change[i] = mean(differences.map(Math.abs)) ** 3;
    entry[i] = mean(differences.map((x) => Math.max(0, x))) ** 3;
  }
  return { change, entry };
}

export interface Bars {
  /** Half beats from the first to the first bar line. */
  readonly offset: number;
  /** How sure it is that the bar line is on a beat and not between two, from 0 to 1. */
  readonly onBeat: number;
}

/** A sound this close to a beat is on it. */
const NEAR_S = 0.06;

/** Judges every place where the bar could start by the clues that fall there. `startS`: first sound. */
export function findBars(
  { clues, timesS }: HalfBeats,
  beatsPerBar: BeatsPerBar,
  startS: number,
): Bars {
  const places = Array.from({ length: 2 * beatsPerBar }, (_, i) => i);
  // Each clue as a share above or below its average, for each place in the bar.
  const profile = (clue: Float64Array, almostNothing: number) => {
    const perPlace = places.map((place) =>
      mean(clue.filter((_, i) => i % places.length === place)),
    );
    const usual = mean(perPlace);
    return (place: number) => (perPlace[place % places.length]! - usual) / (usual + almostNothing);
  };
  const kick = profile(clues.kick, 0.05);
  const snare = profile(clues.snare, 0.05);
  const any = profile(clues.any, 0.3);
  const chord = profile(clues.chord, 0.02);
  const quickChord = profile(clues.quickChord, 0.02);
  const bass = profile(clues.bass, 0.05);
  const change = profile(clues.change, 0.001);
  const entry = profile(clues.entry, 0.001);

  // Most songs begin on the first beat of a bar.
  const nearStart = timesS.findIndex((atS) => Math.abs(atS - startS) < NEAR_S);
  const begins = (one: number) => (nearStart >= 0 && nearStart % places.length === one ? 1 : 0);
  const onBeats = (clue: (place: number) => number, one: number) =>
    places.reduce((sum, i) => sum + (i % 2 ? -1 : 1) * clue(one + i), 0) / beatsPerBar;
  const backbeat = (one: number) =>
    beatsPerBar === 4 ? (snare(one + 2) + snare(one + 6) - snare(one) - snare(one + 4)) / 2 : 0;
  // Evidence in natural logarithms. The weights are rounded from a fit to songs with known bar lines.
  const evidence = places.map(
    (one) =>
      kick(one) +
      chord(one) +
      quickChord(one) +
      bass(one) +
      change(one) +
      begins(one) +
      onBeats(kick, one) +
      onBeats(any, one) +
      0.5 * (backbeat(one) + entry(one)),
  );
  const most = Math.max(...evidence);
  const offset = evidence.indexOf(most);
  const chances = evidence.map((value) => Math.exp(value - most));
  const total = chances.reduce((a, b) => a + b, 0);
  return {
    offset,
    onBeat: chances.reduce((sum, chance, i) => sum + ((i - offset) % 2 ? 0 : chance), 0) / total,
  };
}

/** Music in three repeats itself after 3, 6 and 9 beats, and music in four after 4 and 8. */
export function metreOf(half: HalfBeats): BeatsPerBar {
  const inFour = mean([4, 8].map((beats) => repetition(half, beats)));
  const inThree = mean([3, 6, 9].map((beats) => repetition(half, beats)));
  // Four is far more usual, so three has to be clear.
  return inThree > inFour + 0.1 ? 3 : 4;
}

/** How alike the song is a number of beats later: 1 is exactly, 0 not at all. */
export function repetition({ clues }: HalfBeats, beats: number): number {
  const { kick, snare, any, quickChord, bass } = clues;
  return mean([kick, snare, any, quickChord, bass].map((clue) => likenessAfter(clue, 2 * beats)));
}

function likenessAfter(values: Float64Array, steps: number): number {
  const average = mean(values);
  const centred = values.map((value) => value - average);
  const later = centred.slice(steps);
  if (later.length === 0) return 0;
  const product = mean(later.map((value, i) => value * centred[i]!));
  return product / (mean(centred.map((value) => value ** 2)) || 1);
}
