// Which notes our own band plays. Only the five of the pentatonic scale of a key: they also lie in its relative key and in
// both neighbours, and those are what a key finder confuses it with.
import type { Tonic } from './key.ts';
import { pitchClass } from './lib/pitch.ts';
import { mean } from './lib/stats.ts';

export type Mode = 'minor' | 'major';
export const modeOf = ({ isMajor }: Tonic): Mode => (isMajor ? 'major' : 'minor');

/** Semitones above the first note of the key. */
export const FIVE: Readonly<Record<Mode, readonly number[]>> = {
  minor: [0, 3, 5, 7, 10],
  major: [0, 2, 4, 7, 9],
};

export interface Chord {
  /** What the bass plays under it, in semitones above the first note of the key. */
  readonly root: number;
  /** What the right hand plays. */
  readonly tones: readonly number[];
}

export const CHORDS = {
  minor: {
    i: { root: 0, tones: [0, 3, 7] },
    i7: { root: 0, tones: [3, 7, 10] },
    i11: { root: 0, tones: [3, 5, 10] },
    III: { root: 3, tones: [3, 7, 10] },
    III6: { root: 3, tones: [0, 3, 7] },
    iv7s: { root: 5, tones: [0, 3, 10] },
    v7s: { root: 7, tones: [0, 5, 10] },
    VIIs: { root: 10, tones: [0, 3, 5] },
  },
  major: {
    I: { root: 0, tones: [0, 4, 7] },
    I69: { root: 0, tones: [2, 4, 9] },
    ii7s: { root: 2, tones: [0, 7, 9] },
    V2: { root: 7, tones: [2, 7, 9] },
    vi: { root: 9, tones: [0, 4, 9] },
    vi7: { root: 9, tones: [0, 4, 7] },
  },
} as const satisfies Record<Mode, Record<string, Chord>>;

/** One chord for each of four bars. */
export type Progression<M extends Mode> = readonly [
  keyof (typeof CHORDS)[M],
  keyof (typeof CHORDS)[M],
  keyof (typeof CHORDS)[M],
  keyof (typeof CHORDS)[M],
];

/** The chord on which a key rests. */
export const homeChord = (key: Tonic): Chord => (key.isMajor ? CHORDS.major.I : CHORDS.minor.i);

/** A chord of a key, with its notes as pitch classes. */
export function chordIn(key: Tonic, { root, tones }: Chord): Chord {
  const place = (semitones: number) => pitchClass(key.tonic + semitones);
  return { root: place(root), tones: tones.map(place) };
}

/** The five notes of a key, as pitch classes. */
export function fiveOf(key: Tonic): ReadonlySet<number> {
  return new Set(FIVE[modeOf(key)].map((semitones) => pitchClass(key.tonic + semitones)));
}

/** The first note from `low` up that has this pitch class. Notes are counted as in MIDI. */
export const noteFrom = (low: number, tone: number): number => low + pitchClass(tone - low);

/** The lowest and the highest note of a right hand that plays chords. */
export const HAND = [55, 79] as const;
/** No hand reaches further, in semitones. */
const WIDEST = 16;
/** Two notes nearer than a minor third growl when the upper one lies below this. */
const CLEAR_FROM = 62;
const NARROWEST = 3;

/** The inversion that moves least from the chord before it, from low to high. */
export function voiced(
  tones: readonly number[],
  before: readonly number[] | null,
  [low, high]: readonly [number, number] = HAND,
): readonly number[] {
  const inversions = tones
    .map((tone) => {
      const first = noteFrom(low, tone);
      return [first, first + 12, first + 24].filter((note) => note <= high);
    })
    .reduce<readonly (readonly number[])[]>(
      (chords, notes) => chords.flatMap((chord) => notes.map((note) => [...chord, note])),
      [[]],
    )
    .map((chord) => chord.toSorted((a, b) => a - b))
    .filter(isPlayable);
  const centre = (low + high) / 2;
  const costs = inversions.map((chord) => moveTo(chord, before ?? [centre], centre));
  return inversions[costs.indexOf(Math.min(...costs))]!;
}

function isPlayable(chord: readonly number[]): boolean {
  if (chord.at(-1)! - chord[0]! > WIDEST) return false;
  return chord.every(
    (note, i) => i === 0 || note >= CLEAR_FROM || note - chord[i - 1]! >= NARROWEST,
  );
}

/** How far the fingers move. Of two that move equally far, a narrow chord in the middle of the keys is better. */
function moveTo(chord: readonly number[], goal: readonly number[], centre: number): number {
  const steps = chord.map((note) => Math.min(...goal.map((from) => Math.abs(from - note))));
  const moved = steps.reduce((sum, step) => sum + step);
  const width = chord.at(-1)! - chord[0]!;
  return moved + width / 100 + Math.abs(mean(chord) - centre) / 10;
}

/** The notes of the next song's first chord, then the rest, by how well they say where the music goes. */
const ARRIVING: Readonly<Record<Mode, readonly number[]>> = {
  minor: [0, 3, 7, 10, 5, 2],
  major: [0, 4, 7, 9, 5, 2],
};

/**
 * The hinge between two keys: up to three notes that both scales have, those of the next song's first chord first. Null when
 * they share fewer than two.
 */
export function pivotOf(from: Tonic, to: Tonic): Chord | null {
  const shared = sharedBy(from, to);
  if (shared.length < 2) return null;
  const goal = ARRIVING[modeOf(to)].map((semitones) => pitchClass(to.tonic + semitones));
  const wanted = goal.filter((tone) => shared.includes(tone));
  const tones = [...new Set([...wanted, ...shared])].slice(0, 3);
  // The five notes of a key lie side by side on the circle of fifths, so one of those they share has its fifth there too.
  const root = [...tones, ...shared].find((tone) => shared.includes(pitchClass(tone + 7)))!;
  return { root, tones };
}

function sharedBy(a: Tonic, b: Tonic): readonly number[] {
  const others = fiveOf(b);
  return [...fiveOf(a)].filter((tone) => others.has(tone));
}

/** Semitones above the first note of the key. 0 to 4 are the five notes from there up, and 5 is the octave. */
export function semitonesOf(degree: number, key: Tonic): number {
  const five = FIVE[modeOf(key)];
  return five[degree % five.length]! + 12 * Math.floor(degree / five.length);
}

/**
 * The first note of the key in the octave in which a whole tune lies inside the range of an instrument, as near to its middle
 * as it can. `tune` is in semitones above that note.
 */
export function octaveFor(
  tune: readonly number[],
  key: Tonic,
  [low, high]: readonly [number, number],
): number {
  const centre = mean(tune);
  const lowest = noteFrom(low - Math.min(...tune), key.tonic);
  const octaves = [lowest, lowest + 12].filter((first) => first + Math.max(...tune) <= high);
  const offCentre = (first: number) => Math.abs(first + centre - (low + high) / 2);
  return octaves.reduce((best, first) => (offCentre(first) < offCentre(best) ? first : best));
}
