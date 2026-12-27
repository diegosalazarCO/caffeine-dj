import { describe, expect, it } from 'vitest';
import type { Part } from '../../core/sheet/sheet.ts';
import { STRAND_COUNT, Strands } from '../../core/sheet/strands.ts';
import { POINT, STYLE, type Scene } from '../leg/scene.ts';
import { Drawing, newTops, staffOf, TOP } from './drawing.ts';
import { NOW_INK, ROLE_INKS, STAFF_INK } from './inks.ts';
import { planOf } from './plans.ts';
import { linesOf, rangeOf } from './score.ts';
import { BAR_S, note, partOf, sheetOf } from './testing.ts';

const WIDE = { width: 1920, height: 1080 };
const drawingOf = (layout: 'body' | 'score', parts: Part[], size = WIDE) => {
  const strands = new Strands(sheetOf(parts));
  const plan = planOf(layout, size, BAR_S).score!;
  return { drawing: new Drawing(strands, plan, size), plan, lines: linesOf(strands) };
};
/** The points of all cables that are drawn in one ink, in the order of the scene. */
function pointsIn(scene: Scene, ink: number): number[] {
  const found = new Set<number>();
  for (let i = 0; i < scene.pieces.length; i += 2)
    if (scene.styles[scene.pieces[i + 1]! * STYLE + 7] === ink)
      for (let k = 0; k < 4; k++) found.add(scene.pieces[i]! + k);
  return [...found].sort((a, b) => a - b);
}
const halfOf = (scene: Scene, point: number) => scene.points[point * POINT + 2]!;
const widest = (scene: Scene, ink: number) =>
  Math.max(...pointsIn(scene, ink).map((point) => halfOf(scene, point)));
/** How far the part of a line reaches that is wider than so much, in pixels along the way of time. */
function longOf(scene: Scene, ink: number, wider: number, way: 0 | 1 = 0): number {
  const places = pointsIn(scene, ink)
    .filter((point) => halfOf(scene, point) > wider)
    .map((point) => scene.points[point * POINT + way]!);
  return places.length ? Math.max(...places) - Math.min(...places) : 0;
}

/** A tune that hits a note at 3 s and holds one from 4 s to 6 s, over a kick on every beat. */
const SONG = [
  partOf('tune', [note(3, 0.1, 60), note(4, 2, 67)]),
  partOf(
    'kick',
    Array.from({ length: 40 }, (_, i) => note(i / 2, 0.1)),
  ),
];

describe('the score alone', () => {
  it('draws a held note as a long bulge and a hit as a short bead', () => {
    const { drawing, plan } = drawingOf('score', [partOf('tune', [note(4, 2, 67)])]);
    drawing.write(7, null);
    const held = longOf(drawing.scene, ROLE_INKS.tune, 4);
    expect(held).toBeGreaterThan(1.8 * plan.perS);
    expect(held).toBeLessThan(2 * plan.perS);
    const hit = drawingOf('score', [partOf('tune', [note(4, 0.1, 67)])]);
    hit.drawing.write(7, null);
    const bead = longOf(hit.drawing.scene, ROLE_INKS.tune, 4);
    expect(bead).toBeGreaterThan(0);
    expect(bead).toBeLessThan(0.1 * plan.perS);
  });

  it('opens a note as it reaches now, and keeps what has sounded nearly as open', () => {
    const { drawing } = drawingOf('score', [partOf('tune', [note(4, 2, 67)])]);
    const { scene } = drawing;
    drawing.write(1, null);
    const coming = widest(scene, ROLE_INKS.tune);
    drawing.write(5, null);
    const sounding = widest(scene, ROLE_INKS.tune);
    drawing.write(8, null);
    const sounded = widest(scene, ROLE_INKS.tune);
    expect(sounding).toBeCloseTo(7.6, 1);
    expect(coming).toBeLessThan(0.55 * sounding);
    expect(coming).toBeGreaterThan(2);
    expect(sounded).toBeLessThan(sounding);
    expect(sounded).toBeGreaterThan(0.8 * sounding);
  });

  it('puts a high note above a low one, and what keeps time at the very bottom', () => {
    const { drawing } = drawingOf('score', SONG);
    const { scene } = drawing;
    drawing.write(6.5, null);
    const heightsOf = (ink: number, wider: number) =>
      pointsIn(scene, ink)
        .filter((point) => halfOf(scene, point) > wider)
        .map((point) => ({ x: scene.points[point * POINT]!, y: scene.points[point * POINT + 1]! }));
    const tune = heightsOf(ROLE_INKS.tune, 4).sort((a, b) => a.x - b.x);
    // Time runs to the left, so the hit lies left of the held note, and lower.
    expect(tune[0]!.y).toBeGreaterThan(tune.at(-1)!.y);
    const kick = heightsOf(ROLE_INKS.kick, 1);
    expect(kick.length).toBeGreaterThan(0);
    for (const { y } of kick) expect(y).toBeGreaterThan(tune[0]!.y);
    expect(widest(scene, ROLE_INKS.kick)).toBeLessThan(0.5 * widest(scene, ROLE_INKS.tune));
  });

  it('shows nothing of a line that rests for longer than a bar', () => {
    const { drawing } = drawingOf('score', [partOf('tune', [note(1, 0.1, 60), note(25, 0.1, 60)])]);
    drawing.write(14, null);
    expect(widest(drawing.scene, ROLE_INKS.tune)).toBe(0);
    drawing.write(24, null);
    expect(widest(drawing.scene, ROLE_INKS.tune)).toBeGreaterThan(0);
  });

  it('gives the same picture for the same time, whatever was drawn before', () => {
    const { drawing } = drawingOf('score', SONG);
    drawing.write(5, null);
    const first = drawing.scene.points.slice();
    drawing.write(17, null);
    drawing.write(0, null);
    drawing.write(5, null);
    expect(drawing.scene.points).toEqual(first);
    expect(drawingOf('score', SONG).drawing.scene.pieces).toEqual(drawing.scene.pieces);
  });

  it('moves a note by the same way for every second, and never moves the staff or the line of now', () => {
    const { drawing, plan } = drawingOf('score', [partOf('tune', [note(4, 2, 67)])]);
    const { scene } = drawing;
    const middle = () => {
      const open = pointsIn(scene, ROLE_INKS.tune)
        .filter((point) => halfOf(scene, point) > 4)
        .map((point) => scene.points[point * POINT]!);
      return (Math.max(...open) + Math.min(...open)) / 2;
    };
    const still = [...pointsIn(scene, NOW_INK), ...pointsIn(scene, STAFF_INK).slice(0, 6)];
    const placesOf = () => still.map((point) => scene.points[point * POINT]!);
    drawing.write(6.5, null);
    const [from, fixed] = [middle(), placesOf()];
    drawing.write(7, null);
    expect(from - middle()).toBeCloseTo(0.5 * plan.perS, 0);
    expect(placesOf()).toEqual(fixed);
    expect(pointsIn(scene, NOW_INK)).toHaveLength(6);
    expect(scene.points[pointsIn(scene, NOW_INK)[0]! * POINT]).toBeCloseTo(0.6 * WIDE.width);
  });

  it('lets the notes fall from above in an upright picture', () => {
    const size = { width: 1080, height: 1920 };
    const { drawing, plan } = drawingOf('score', [partOf('tune', [note(4, 2, 67)])], size);
    drawing.write(6.3, null);
    expect(longOf(drawing.scene, ROLE_INKS.tune, 4, 1)).toBeGreaterThan(1.8 * plan.perS);
    expect(longOf(drawing.scene, ROLE_INKS.tune, 4, 0)).toBeLessThan(1);
  });
});

describe('the lanes of a score', () => {
  /** Where the bead of the hit at a time lies across the score: the middle of what is wide there. */
  function laneAt(scene: Scene, ink: number, x: number): number {
    const beads = pointsIn(scene, ink).filter(
      (point) => halfOf(scene, point) > 1 && Math.abs(scene.points[point * POINT]! - x) < 12,
    );
    expect(beads.length).toBeGreaterThan(0);
    return beads.reduce((sum, point) => sum + scene.points[point * POINT + 1]!, 0) / beads.length;
  }

  it('has the cymbals at the very top in the order of the sheet, the other drums next to them, and the kick at the very bottom', () => {
    const { drawing, plan } = drawingOf('score', [
      partOf('drum', [note(4, 0.1)], 'clap'),
      partOf('kick', [note(4.5, 0.1)]),
      partOf('cymbal', [note(5, 0.1)], 'hats'),
      partOf('tune', [note(5.5, 0.4, 50), note(6, 0.4, 70)]),
      partOf('cymbal', [note(6.5, 0.1)], 'ride'),
    ]);
    drawing.write(7, null);
    const xOf = (atS: number) => plan.now.x - (7 - atS - 0.05) * plan.perS;
    const { scene } = drawing;
    const [clap, kick, hats, ride] = [4, 4.5, 5, 6.5].map((atS) =>
      laneAt(scene, ROLE_INKS.drum, xOf(atS)),
    );
    const [low, high] = [5.5, 6].map((atS) => laneAt(scene, ROLE_INKS.tune, xOf(atS + 0.1)));
    // From the top of the picture down.
    expect([hats, ride, clap, high, low, kick]).toEqual(
      [hats, ride, clap, high, low, kick].sort((a, b) => a! - b!),
    );
    expect(new Set([hats, ride, clap, high, low, kick]).size).toBe(6);
  });

  it('gives a voice that only speaks a lane above the kick and below every pitch, with beads as wide as its notes', () => {
    const { drawing, plan } = drawingOf('score', [
      partOf('voice', [note(4, 0.3)], 'words'),
      partOf('kick', [note(5, 0.1)]),
      partOf('tune', [note(6, 0.4, 40)]),
    ]);
    drawing.write(7, null);
    const xOf = (atS: number) => plan.now.x - (7 - atS - 0.05) * plan.perS;
    const { scene } = drawing;
    const words = laneAt(scene, ROLE_INKS.voice, xOf(4.1));
    expect(words).toBeLessThan(laneAt(scene, ROLE_INKS.kick, xOf(5)));
    expect(words).toBeGreaterThan(laneAt(scene, ROLE_INKS.tune, xOf(6.1)));
    expect(widest(scene, ROLE_INKS.voice)).toBeGreaterThan(5);
  });
});

describe('a score that is hard to draw', () => {
  it('draws a song of 200 beats a minute with one beat in a bar into a body', () => {
    const strands = new Strands({
      ...sheetOf([partOf('tune', [note(1, 0.2, 60), note(1.3, 0.2, 64)])]),
      ...{ bpm: 200, beatsPerBar: 1 },
    });
    const plan = planOf('body', WIDE, 0.3).score!;
    const drawing = new Drawing(strands, plan, WIDE);
    const tops = newTops();
    for (let strand = 0; strand < STRAND_COUNT; strand++) tops.set([300, 100, 0, 1], strand * TOP);
    drawing.write(1.1, tops);
    expect(drawing.scene.points.every(Number.isFinite)).toBe(true);
    expect(widest(drawing.scene, ROLE_INKS.tune)).toBeGreaterThan(5);
  });

  const twenty = Array.from({ length: 20 }, (_, i) =>
    partOf(
      'chords',
      [48, 52, 55, 59].map((midi) => note(1, 6, midi + (i % 12))),
      `pad ${i}`,
    ),
  );

  it('draws twenty parts with chords of four in a picture of 3840 by 2160, with as many points as in a small one', () => {
    const large = drawingOf('score', twenty, { width: 3840, height: 2160 });
    large.drawing.write(4, null);
    expect(large.lines).toHaveLength(80);
    expect(widest(large.drawing.scene, ROLE_INKS.chords)).toBeCloseTo(2 * 5.2, 1);
    const small = drawingOf('score', twenty);
    expect(large.drawing.scene.points.length).toBe(small.drawing.scene.points.length);
    expect(large.drawing.scene.points.length / POINT).toBeLessThanOrEqual(65535);
  });

  it('gives each line fewer points when there are more lines than a scene has room for', () => {
    const many = Array.from({ length: 5 }, () => twenty).flat();
    const { drawing, plan } = drawingOf('score', many);
    drawing.write(4, null);
    expect(drawing.scene.points.length / POINT).toBeLessThanOrEqual(65535);
    expect(widest(drawing.scene, ROLE_INKS.chords)).toBeCloseTo(5.2, 1);
    expect(longOf(drawing.scene, ROLE_INKS.chords, 4)).toBeGreaterThan(2.5 * plan.perS);
  });

  it('says so when there are more lines than could ever be drawn', () => {
    const tooMany = Array.from({ length: 60 }, () => twenty).flat();
    expect(() => drawingOf('score', tooMany)).toThrow('Too many lines for one score');
  });
});

describe('the score of a body', () => {
  const tops = newTops();
  for (let strand = 0; strand < STRAND_COUNT; strand++)
    tops.set([300 + 20 * strand, 100 + 5 * strand, 0, 1], strand * TOP);

  /** The points of the tune that are drawn with a width, and of those the ones in the score and on the way into the body. */
  function partsOf(scene: Scene, nowX: number) {
    const open = pointsIn(scene, ROLE_INKS.tune).filter((point) => halfOf(scene, point) > 0);
    const isFlat = (point: number) => scene.points[point * POINT]! >= nowX - 1e-3;
    return { open, flat: open.filter(isFlat), bent: open.filter((point) => !isFlat(point)) };
  }
  const widestOf = (scene: Scene, points: readonly number[]) =>
    Math.max(0, ...points.map((point) => halfOf(scene, point)));

  it('opens a note at now and not before, where the line still lies flat at its pitch', () => {
    const { drawing, plan } = drawingOf('body', [partOf('tune', [note(4, 2, 67)])]);
    const { scene } = drawing;
    // A fifth of a second before it sounds, the note is as thin as all that is to come, and none of it has left the score.
    drawing.write(3.8, tops);
    const before = partsOf(scene, plan.now.x);
    const coming = widestOf(scene, before.flat);
    expect(coming).toBeGreaterThan(2);
    expect(widestOf(scene, before.bent)).toBeLessThan(0.6);
    // While it sounds it is open from the line of now on, and what is to come of it is as thin as before.
    drawing.write(4.6, tops);
    const during = partsOf(scene, plan.now.x);
    const atNow = during.flat.at(-1)!;
    expect(scene.points[atNow * POINT]! - plan.now.x).toBeLessThan(3);
    expect(halfOf(scene, atNow)).toBeGreaterThan(7.4);
    const ahead = during.flat.filter(
      (point) => scene.points[point * POINT]! > plan.now.x + 0.2 * plan.perS,
    );
    expect(widestOf(scene, ahead)).toBeCloseTo(coming, 3);
    expect(coming).toBeLessThan(0.55 * 7.6);
    for (const point of during.flat)
      expect(scene.points[point * POINT + 1]).toBeCloseTo(scene.points[atNow * POINT + 1]!, 3);
  });

  it('brings a note to the top of its cable so long after it has sounded as the plan says', () => {
    const { drawing, plan, lines } = drawingOf('body', [partOf('tune', [note(4, 2, 67)])]);
    const { scene } = drawing;
    const { strand } = lines[0]!;
    expect(plan.joinS).toBe(0.5);
    const lastOf = () => partsOf(scene, plan.now.x).open.at(-1)!;
    // Half of the way: the note is on it, and the end of the line at the cable is still a thread.
    drawing.write(4.25, tops);
    expect(halfOf(scene, lastOf())).toBeLessThan(0.6);
    const onTheWay = partsOf(scene, plan.now.x).bent.filter((point) => halfOf(scene, point) > 5);
    expect(widestOf(scene, onTheWay)).toBeCloseTo(7.6, 1);
    const [topX, topY] = [tops[strand * TOP]!, tops[strand * TOP + 1]!];
    const whole = Math.hypot(plan.now.x - topX, plan.now.y + plan.across.y / 2 - topY);
    for (const point of onTheWay) {
      const [x, y] = [scene.points[point * POINT]!, scene.points[point * POINT + 1]!];
      expect(Math.hypot(x - topX, y - topY)).toBeGreaterThan(0.25 * whole);
    }
    // The whole way and a little more: the note is at the top of the cable, as open as it sounded.
    drawing.write(4.7, tops);
    const last = lastOf() * POINT;
    expect(scene.points[last]).toBeCloseTo(tops[strand * TOP]!, 3);
    expect(scene.points[last + 1]).toBeCloseTo(tops[strand * TOP + 1]!, 3);
    expect(halfOf(scene, lastOf())).toBeCloseTo(7.6, 1);
    // And goes on into the cable, the way the cable goes.
    expect(scene.points[last + POINT]).toBeCloseTo(tops[strand * TOP]!, 3);
    expect(scene.points[last + POINT + 1]).toBeGreaterThan(tops[strand * TOP + 1]!);
  });

  it('leaves the score at the height of its pitch, and nothing of it lies beyond the body', () => {
    const { drawing, plan } = drawingOf('body', [partOf('tune', [note(4, 2, 67)])]);
    const { scene } = drawing;
    drawing.write(5, tops);
    const { open, flat, bent } = partsOf(scene, plan.now.x);
    expect(flat.length).toBeGreaterThan(10);
    expect(bent.length).toBeGreaterThan(10);
    for (const point of flat)
      expect(scene.points[point * POINT + 1]).toBeCloseTo(scene.points[flat[0]! * POINT + 1]!, 3);
    for (const point of open) expect(scene.points[point * POINT]).toBeGreaterThanOrEqual(299.99);
  });

  it('has a line for now, and a staff only where the score is', () => {
    const { drawing, plan } = drawingOf('body', SONG);
    const now = pointsIn(drawing.scene, NOW_INK);
    expect(now.length).toBeGreaterThan(0);
    for (const point of now) expect(drawing.scene.points[point * POINT]).toBeCloseTo(plan.now.x, 3);
    for (const point of pointsIn(drawing.scene, STAFF_INK).slice(0, 6))
      expect(drawing.scene.points[point * POINT]).toBeGreaterThanOrEqual(plan.now.x - 1e-3);
  });
});

describe('the staff', () => {
  it('has a line for each pitch that sounds much, and marks the one that sounds most', () => {
    const lines = linesOf(
      new Strands(
        sheetOf([
          partOf('tune', [note(0, 4, 60), note(4, 2, 67), note(6, 1, 72), note(7, 0.01, 61)]),
        ]),
      ),
    );
    const staff = staffOf(lines, rangeOf(lines));
    expect(staff).toEqual([
      { midi: 60, isKeynote: true },
      { midi: 67, isKeynote: false },
      { midi: 72, isKeynote: true },
    ]);
  });

  it('carries a mark for each bar, which runs with the notes', () => {
    const { drawing, plan } = drawingOf('score', [
      partOf('tune', [note(0, 4, 60), note(4, 2, 67)]),
    ]);
    const { scene } = drawing;
    const marksAt = () => {
      // After the lines of the staff, six points for each mark, all in the ink of the staff.
      const points = pointsIn(scene, STAFF_INK).slice(2 * 6);
      const places = new Set<number>();
      for (const point of points)
        if (halfOf(scene, point) > 0) places.add(Math.round(scene.points[point * POINT]!));
      return [...places].sort((a, b) => a - b);
    };
    drawing.write(10, null);
    const before = marksAt();
    expect(before.length).toBeGreaterThanOrEqual(4);
    expect(before[1]! - before[0]!).toBeCloseTo(BAR_S * plan.perS, -1);
    expect(before).toContain(Math.round(plan.now.x));
    drawing.write(10.5, null);
    expect(marksAt()).toContain(Math.round(plan.now.x - 0.5 * plan.perS));
  });
});
