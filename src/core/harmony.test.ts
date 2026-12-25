import { describe, expect, it } from 'vitest';
import {
  chordIn,
  CHORDS,
  fiveOf,
  HAND,
  homeChord,
  modeOf,
  noteFrom,
  octaveFor,
  pivotOf,
  semitonesOf,
  voiced,
} from './harmony.ts';
import { pitchClass } from './lib/pitch.ts';
import { seededRandom } from './lib/random.ts';
import { PADS } from './pads.ts';

const minor = (tonic: number) => ({ tonic, isMajor: false });
const major = (tonic: number) => ({ tonic, isMajor: true });
const KEYS = Array.from({ length: 12 }, (_, tonic) => [minor(tonic), major(tonic)]).flat();
const [C, D, E_FLAT, E, F, G, A, B_FLAT] = [0, 2, 3, 4, 5, 7, 9, 10];

describe('the five notes', () => {
  it('are those that a key shares with its relative', () => {
    expect([...fiveOf(minor(A))].toSorted()).toEqual([...fiveOf(major(C))].toSorted());
    expect([...fiveOf(major(C))]).toEqual([C, D, E, G, A]);
    expect([...fiveOf(minor(C))]).toEqual([C, E_FLAT, F, G, B_FLAT]);
  });

  it('are counted from the first one up', () => {
    expect([0, 1, 2, 3, 4, 5].map((degree) => semitonesOf(degree, minor(C)))).toEqual([
      ...[0, 3, 5, 7, 10, 12],
    ]);
    expect([0, 1, 2, 3, 4, 5].map((degree) => semitonesOf(degree, major(C)))).toEqual([
      ...[0, 2, 4, 7, 9, 12],
    ]);
  });
});

describe('a chord', () => {
  it('moves with its key', () => {
    expect(chordIn(minor(D), homeChord(minor(D)))).toEqual({ root: D, tones: [D, F, A] });
    expect(chordIn(major(G), CHORDS.major.V2)).toEqual({ root: D, tones: [A, D, E] });
  });

  it('has its root on the lowest string that reaches it', () => {
    expect(noteFrom(28, E)).toBe(28);
    expect(noteFrom(28, E_FLAT)).toBe(39);
    expect(noteFrom(40, C)).toBe(48);
  });

  it('begins in the middle of the keys, and then moves as little as it can', () => {
    const first = voiced([C, E_FLAT, G], null);
    expect(first).toEqual([63, 67, 72]);
    // C and E flat stay, and G goes up to B flat.
    expect(voiced([C, E_FLAT, B_FLAT], first)).toEqual([63, 70, 72]);
  });

  it('is never wider than a hand', () => {
    // G, E flat and C from 55 to 72 would be nearer, but 17 semitones wide.
    expect(voiced([C, E_FLAT, G], [56, 63, 71])).toEqual([55, 60, 63]);
  });

  it.each([
    ['a right hand usually plays', HAND],
    ['it plays under a horn', PADS.jazz.hand!],
  ])('never growls, and stays where %s', (_, range) => {
    const chords = KEYS.flatMap((key) =>
      Object.values(CHORDS[modeOf(key)]).map((chord) => chordIn(key, chord).tones),
    );
    const random = seededRandom(1);
    let hand: readonly number[] | null = null;
    for (let step = 0; step < 5000; step++) {
      const tones: readonly number[] = chords[Math.floor(random() * chords.length)]!;
      hand = voiced(tones, hand, range);
      expect(hand.map(pitchClass).toSorted()).toEqual(tones.toSorted());
      expect([hand[0]! >= range[0], hand[2]! <= range[1]]).toEqual([true, true]);
      for (const [i, note] of hand.slice(1).entries())
        if (note < 62) expect(note - hand[i]!).toBeGreaterThan(2);
    }
  });
});

describe('the pivot of two keys', () => {
  it('has the notes that both have, those of the next first chord first', () => {
    expect(pivotOf(major(C), major(D))).toEqual({ root: D, tones: [D, A, E] });
    expect(pivotOf(major(C), major(E_FLAT))).toEqual({ root: C, tones: [G, C] });
    expect(pivotOf(minor(A), major(C))).toEqual({ root: C, tones: [C, E, G] });
  });

  it('is missing where they share fewer than two', () => {
    expect(pivotOf(minor(C), minor(E))).toBe(null);
    expect(pivotOf(major(C), major(6))).toBe(null);
  });

  it('lies in both, also as a power chord', () => {
    for (const from of KEYS)
      for (const to of KEYS) {
        const pivot = pivotOf(from, to);
        if (!pivot) continue;
        for (const note of [pivot.root, pitchClass(pivot.root + 7), ...pivot.tones])
          for (const key of [from, to]) expect(fiveOf(key)).toContain(note);
      }
  });
});

it('puts a tune in the octave that is nearest to the middle of an instrument', () => {
  const tune = [12, 10, 7, 10, 7, 5, 0];
  expect(octaveFor(tune, minor(C), [55, 78])).toBe(60);
  expect(octaveFor(tune, minor(C), [70, 93])).toBe(72);
  // Two octaves fit. The tune lies 3.5 semitones from the middle in the lower one, and 8.5 in the other.
  expect(octaveFor([0, 3], minor(C), [55, 75])).toBe(60);
});
