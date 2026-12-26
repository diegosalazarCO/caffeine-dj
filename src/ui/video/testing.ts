// Small songs for the tests of the film.
import type { Note, Part, Role, Sheet } from '../../core/sheet/sheet.ts';

/** A bar is 2 s long. */
export const BAR_S = 2;

export const note = (atS: number, lengthS: number, midi: number | null = null): Note => ({
  ...{ atS, lengthS, midi },
  strength: 1,
});
export const partOf = (role: Role, notes: readonly Note[], name: string = role): Part => ({
  ...{ name, role, notes },
});
export const sheetOf = (parts: readonly Part[], lengthS = 30): Sheet => ({
  ...{ title: 'Test', bpm: 120, beatsPerBar: 4, firstBeatS: 0, lengthS, parts },
  ...{ fullness: [], tension: [], chords: [] },
});
