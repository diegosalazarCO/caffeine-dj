import { describe, expect, it } from 'vitest';
import type { Sheet } from '../../core/sheet/sheet.ts';
import { Strands } from '../../core/sheet/strands.ts';
import { Figure } from '../leg/figure.ts';
import { FIGURES } from '../leg/figures.ts';
import { ONE_LEG } from '../leg/one-leg.ts';
import { STYLE } from '../leg/scene.ts';
import { SheetEars } from '../leg/sheet-ears.ts';
import { danceAt, laidIn, MAC, placeIn } from '../leg/testing.ts';
import { showingNotes } from './beads.ts';

/** One note of a tune, held from 1 s to 3 s. With no other note in the song it lies on the first strand of a tune, 4. */
const HELD: Sheet = {
  ...{ title: 'Test', bpm: 120, beatsPerBar: 4, firstBeatS: 0, lengthS: 20 },
  parts: [{ name: 'tune', role: 'tune', notes: [{ atS: 1, lengthS: 2, midi: 60, strength: 1 }] }],
  ...{ fullness: [], tension: [], chords: [] },
};

describe.each(FIGURES)('the $label with cables that show notes', ({ design }) => {
  it('is the same figure at rest, to the last bit', () => {
    const [plain, noted] = [new Figure(MAC, design), new Figure(MAC, showingNotes(design))];
    expect(noted.scene.points).toEqual(plain.scene.points);
    expect(noted.scene.styles).toEqual(plain.scene.styles);
    expect(noted.scene.pieces).toEqual(plain.scene.pieces);
  });

  it('dances as the same figure while nothing sounds', () => {
    const [plain, noted] = [new Figure(MAC, design), new Figure(MAC, showingNotes(design))];
    const ears = new SheetEars(new Strands({ ...HELD, parts: [] }));
    for (let i = 1; i <= 30; i++)
      for (const figure of [plain, noted]) figure.move(danceAt(i / 30), ears, 1 / 60);
    expect(noted.scene.points).toEqual(plain.scene.points);
  });
});

describe('a thin cable', () => {
  /** How many times as wide as at rest the thin cable of the tune's strand is at its widest place, 2 s into the song. */
  function widest(design: typeof ONE_LEG): number {
    const figure = new Figure(MAC, design);
    const ears = new SheetEars(new Strands(HELD));
    for (let i = 1; i <= 120; i++) {
      ears.timeS = i / 60;
      figure.move(danceAt(i / 30), ears, 1 / 60);
    }
    const cable = laidIn(figure)[0]!.find(
      ({ spec }) => spec.kind === 'middle' && spec.voice === 4,
    )!;
    const rest = figure.scene.styles[cable.id * STYLE + 1]!;
    const halves = Array.from(cable.rows, (_, i) => placeIn(figure.scene, cable, i).half);
    return Math.max(...halves) / rest;
  }

  it('only swings in the player, and swells where a note is here', () => {
    expect(widest(ONE_LEG)).toBeCloseTo(1, 6);
    expect(widest(showingNotes(ONE_LEG))).toBeGreaterThan(3);
  });
});
