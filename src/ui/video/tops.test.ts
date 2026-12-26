import { describe, expect, it } from 'vitest';
import { STRAND_COUNT, Strands } from '../../core/sheet/strands.ts';
import { Figure } from '../leg/figure.ts';
import { FIGURES } from '../leg/figures.ts';
import { ONE_LEG } from '../leg/one-leg.ts';
import { STYLE } from '../leg/scene.ts';
import { PLACES } from '../leg/shape.ts';
import { MAC } from '../leg/testing.ts';
import { showingNotes } from './beads.ts';
import { newTops, TOP } from './drawing.ts';
import { INK_NAMES, ROLE_INKS, strandInks } from './inks.ts';
import { linesOf } from './score.ts';
import { note, partOf, sheetOf } from './testing.ts';
import { BodyTops, dress, topOf } from './tops.ts';

describe.each(FIGURES)('the tops of the $label', ({ design }) => {
  const figure = new Figure(MAC, showingNotes(design, true));
  const tops = newTops();
  new BodyTops(figure).read(tops, { x: 100, y: 50 });

  it('has a place for every strand, inside the picture of the figure, and a way one pixel long', () => {
    const { box } = figure.scene;
    for (let strand = 0; strand < STRAND_COUNT; strand++) {
      const [x, y, wayX, wayY] = tops.subarray(strand * TOP, (strand + 1) * TOP);
      expect(x! - 100).toBeGreaterThanOrEqual(-1);
      expect(x! - 100).toBeLessThanOrEqual(box.width + 1);
      expect(y! - 50).toBeGreaterThanOrEqual(-1);
      expect(y! - 50).toBeLessThanOrEqual(box.height + 1);
      expect(Math.hypot(wayX!, wayY!)).toBeCloseTo(1);
    }
  });

  it('lies in the picture where the figure does', () => {
    const moved = newTops();
    new BodyTops(figure).read(moved, { x: 107, y: 30 });
    for (let strand = 0; strand < STRAND_COUNT; strand++) {
      const at = strand * TOP;
      expect(moved[at]! - tops[at]!).toBeCloseTo(7, 3);
      expect(moved[at + 1]! - tops[at + 1]!).toBeCloseTo(-20, 3);
      expect(moved.subarray(at + 2, at + 4)).toEqual(tops.subarray(at + 2, at + 4));
    }
  });

  it('begins each strand of a melody at a cable of its own, at the top of a limb', () => {
    const begins = figure.limbs.flatMap(({ cables }) =>
      cables.map(({ first, spec }) => ({ first, voice: spec.voice })),
    );
    const { points } = figure.scene;
    for (const strand of [1, 2, 4, 5, 6]) {
      const near = begins
        .filter(({ voice }) => voice === strand)
        .map(({ first }) =>
          Math.hypot(
            points[first * 4]! + 100 - tops[strand * TOP]!,
            points[first * 4 + 1]! + 50 - tops[strand * TOP + 1]!,
          ),
        );
      // At the first point of the cable, or at the tip of the plug that sits on it.
      expect(Math.min(...near)).toBeLessThan(0.08 * figure.scene.box.height);
    }
  });
});

describe.each(FIGURES)('the cable of each strand of the $label', ({ design }) => {
  const figure = new Figure(MAC, showingNotes(design, true));
  const cables = figure.limbs.flatMap((limb) => limb.cables);
  const beginsAt = ({ rows }: (typeof cables)[number]) => PLACES[rows[0]!]!;
  /** Those into which a line could go at all: on the limb from their first point on, and seen. */
  const mayTake = (strand: number) =>
    cables.filter(
      ({ spec }) =>
        spec.voice === strand && !spec.thrown && !spec.hidden && !spec.hangs && !spec.crosses,
    );

  it('begins at the top of a limb wherever the strand has one that does, however thick the others are', () => {
    let lower = 0;
    for (let strand = 0; strand < STRAND_COUNT; strand++) {
      const top = topOf(figure, strand);
      const atTheTop = mayTake(strand).filter((cable) => beginsAt(cable) <= 0.15);
      if (!atTheTop.length) continue;
      expect(beginsAt(top!.cable)).toBeLessThanOrEqual(0.15);
      // The thickest of them.
      expect(top!.cable.spec.width).toBeGreaterThanOrEqual(
        Math.max(
          ...atTheTop
            .filter(({ spec }) => spec.kind === top!.cable.spec.kind)
            .map(({ spec }) => spec.width),
        ) - 1,
      );
      if (
        mayTake(strand).some(
          (cable) => beginsAt(cable) > 0.15 && cable.spec.width > top!.cable.spec.width,
        )
      )
        lower++;
    }
    // Or this would say nothing: some strand has a thicker cable that begins further down.
    if (design === ONE_LEG) expect(lower).toBeGreaterThan(0);
  });

  it('is the one that begins highest where none begins at the top, and none where no cable listens', () => {
    for (let strand = 0; strand < STRAND_COUNT; strand++) {
      const all = mayTake(strand);
      const top = topOf(figure, strand);
      if (!all.length) expect(top).toBeNull();
      else if (all.every((cable) => beginsAt(cable) > 0.15))
        expect(beginsAt(top!.cable)).toBe(Math.min(...all.map(beginsAt)));
    }
  });
});

describe('the one leg of a film', () => {
  const figure = new Figure(MAC, showingNotes(ONE_LEG, true));

  it('has a cable that begins near the top for every strand of a melody, as wide as a strong cable', () => {
    for (const strand of [4, 5, 6, 7, 8]) {
      const widths = figure.limbs
        .flatMap(({ cables }) => cables)
        .filter(({ spec, rows }) => spec.voice === strand && PLACES[rows[0]!]! <= 0.15)
        .map(({ spec }) => spec.width);
      expect(Math.max(...widths)).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps its voices where it stands alone', () => {
    const alone = new Figure(MAC, showingNotes(ONE_LEG));
    const voices = (of: Figure) =>
      of.limbs.flatMap(({ cables }) => cables.map(({ spec }) => spec.voice));
    expect(voices(alone)).toEqual(voices(new Figure(MAC, ONE_LEG)));
    expect(voices(figure)).not.toEqual(voices(alone));
  });

  it('is laid as the leg of the player is: only which strand a cable hears has changed', () => {
    const plain = new Figure(MAC, ONE_LEG);
    expect(figure.scene.points).toEqual(plain.scene.points);
    expect(figure.scene.pieces).toEqual(plain.scene.pieces);
  });
});

describe('the inks of a body', () => {
  const lines = linesOf(
    new Strands(
      sheetOf([
        partOf('voice', [note(0, 4, 64)]),
        partOf('bass', [note(0, 4, 36)]),
        partOf('tune', [note(0, 0.5, 72)]),
        partOf('drum', [note(0, 0.1), note(1, 0.1), note(2, 0.1), note(3, 0.1)]),
      ]),
    ),
  );
  const inks = strandInks(lines);
  const strandOf = (role: string) => lines.find((line) => line.role === role)!.strand;

  it('gives each strand the ink of what sounds on it, and the voice the ink of the cables', () => {
    expect(inks).toHaveLength(STRAND_COUNT);
    expect(inks[strandOf('voice')]).toBe(0);
    expect(inks[strandOf('bass')]).toBe(ROLE_INKS.bass);
    expect(INK_NAMES[ROLE_INKS.bass - 1]).toBe('--strand-bass');
    expect(inks[0]).toBe(0);
  });

  it('lets a drum colour a strand only where nothing with a pitch plays', () => {
    const drum = lines.find((line) => line.role === 'drum')!;
    const shared = strandInks([
      drum,
      {
        ...lines.find((line) => line.role === 'tune')!,
        notes: [{ ...note(0, 0.1, 72), endS: 0.1, strand: drum.strand }],
      },
    ]);
    expect(shared[drum.strand]).toBe(ROLE_INKS.tune);
    expect(strandInks([drum])[drum.strand]).toBe(ROLE_INKS.drum);
  });

  it('writes the ink into the style of each cable and of what sits on it, and nothing else', () => {
    const figure = new Figure(MAC, showingNotes(ONE_LEG, true));
    const before = figure.scene.styles.slice();
    dress(figure, new Array<number>(STRAND_COUNT).fill(0));
    expect(figure.scene.styles).toEqual(before);
    dress(figure, inks);
    const { styles } = figure.scene;
    for (let i = 0; i < styles.length; i++) if (i % STYLE !== 7) expect(styles[i]).toBe(before[i]);
    for (const { cables } of figure.limbs)
      for (const { id, spec } of cables) expect(styles[id * STYLE + 7]).toBe(inks[spec.voice]);
  });

  it('gives a plug the ink of the cable it sits on', () => {
    const figure = new Figure(MAC, showingNotes(ONE_LEG, true));
    // An ink of its own for each strand, so that no plug has the right one by chance.
    const own = Array.from({ length: STRAND_COUNT }, (_, strand) => 1 + (strand % 6));
    dress(figure, own);
    let plugs = 0;
    for (const { plugs: sitting } of figure.limbs)
      sitting.parts.forEach(({ cable }, i) => {
        if (!cable) return;
        plugs++;
        const ink = figure.scene.styles[(sitting.firstStyle + i) * STYLE + 7];
        expect(ink).toBe(own[cable.spec.voice]);
      });
    expect(plugs).toBeGreaterThan(5);
  });

  it('leaves the first strand in the ink of the figure, though a kick plays on it: its cables draw the outline', () => {
    const kick = linesOf(new Strands(sheetOf([partOf('kick', [note(0, 0.1), note(1, 0.1)])])));
    expect(kick[0]!.strand).toBe(0);
    expect(strandInks(kick)[0]).toBe(0);
    const high = linesOf(new Strands(sheetOf([partOf('cymbal', [note(0, 0.1)])])));
    expect(strandInks(high)[high[0]!.strand]).toBe(ROLE_INKS.cymbal);
  });
});
