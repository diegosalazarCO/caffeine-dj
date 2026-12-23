import { describe, expect, it } from 'vitest';
import type { Harmony } from './harmony.ts';
import { findKey } from './key-finder.ts';

/** Chords as notes counted from C, each heard for one frame. */
function played(chords: readonly (readonly number[])[]): Harmony {
  const table = (notesOf: (chord: readonly number[]) => readonly number[]) =>
    Float32Array.from(
      chords.flatMap((chord) =>
        Array.from({ length: 12 }, (_, note) =>
          notesOf(chord).some((played) => played % 12 === note) ? 1 / notesOf(chord).length : 0,
        ),
      ),
    );
  return {
    frames: chords.length,
    chord: table((chord) => chord),
    bass: table((chord) => chord.slice(0, 1)),
  };
}

const major = (root: number) => [root, root + 4, root + 7];
const minor = (root: number) => [root, root + 3, root + 7];

describe('findKey', () => {
  it.each([
    ['C major', 0, '8B'],
    ['G major', 7, '9B'],
    ['F major', 5, '7B'],
    ['E flat major', 3, '5B'],
    ['F sharp major', 6, '2B'],
  ])('puts %s on the Camelot wheel', (_, home, camelot) => {
    const chords = [major(home), major(home + 5), major(home + 7), major(home)];
    const key = findKey(played(chords))!;
    expect(key.camelot).toBe(camelot);
    expect(key.confidence).toBeGreaterThan(0.5);
  });

  it.each([
    ['A minor', 9, '8A'],
    ['E minor', 4, '9A'],
    ['B flat minor', 10, '3A'],
  ])('puts %s on the Camelot wheel', (_, home, camelot) => {
    const chords = [minor(home), minor(home + 5), major(home + 7), minor(home)];
    expect(findKey(played(chords))?.camelot).toBe(camelot);
  });

  it('names none when all notes are heard alike, or nothing is', () => {
    const allNotes = Array.from({ length: 12 }, (_, note) => [note]);
    expect(findKey(played(allNotes))).toBeUndefined();
    expect(findKey(played([]))).toBeUndefined();
  });
});
