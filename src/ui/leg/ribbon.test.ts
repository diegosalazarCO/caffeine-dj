import { describe, expect, it } from 'vitest';
import type { Point } from '../lib/pad.ts';
import { keysOf } from './cables.ts';
import { Figure } from './figure.ts';
import { HAND } from './hand.ts';
import * as drawn from './hand-cables.ts';
import { flat, Ribbon, SHEET, wayOver, type Flat } from './ribbon.ts';
import { rowAt, ROWS, PLACES } from './shape.ts';
import { skinAt } from './skin.ts';
import { covered, laidIn, MAC, placeIn } from './testing.ts';

const { ARM, COIL, INDEX, MIDDLE, RING, PINKY, THUMB, CIGARETTE } = drawn;
const LIMBS = { ARM, COIL, INDEX, MIDDLE, RING, PINKY, THUMB, CIGARETTE };
/** A limb that lies on its sheet, one pixel for each of that. */
const onSheet = (shape: Flat) => new Ribbon({ x: 0, y: 0, scale: SHEET }, shape);
const rest = { turn: 0, lift: 0, give: 0, keys: new Float64Array(5) };
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Where the way over a limb leads to on its sheet. */
function placeAt(shape: Flat, down: number, across: number): Point {
  const limb = onSheet(shape);
  limb.bend(rest);
  const place = down / 100;
  const row = Math.min(ROWS - 2, Math.max(0, rowAt(place)));
  const at = (row: number) => skinAt(limb, row, (Math.PI * across) / 100);
  const share = (place - PLACES[row]!) / (PLACES[row + 1]! - PLACES[row]!);
  const [[x, y], [toX, toY]] = [at(row), at(row + 1)];
  return { x: x + share * (toX - x), y: y + share * (toY - y) };
}

/** A straight bar from the left to the right, that bends in its middle. */
const BAR = flat({
  edges: ['0,0 100,0 200,0', '0,40 100,40 200,40'],
  ...{ size: 1, reach: () => 1, lively: () => 1 },
  joints: [{ by: 'flex', x: 100, y: 20, share: (_, place) => (place > 0.5 ? 1 : 0) }],
  tips: [{ x: 200, y: 20, way: 0, size: 1, long: 3, voice: 0 }],
});

describe('a flat limb', () => {
  it('has each point of a drawn line where it was drawn', () => {
    for (const [name, shape] of Object.entries(LIMBS))
      for (let down = 6; down < 100; down += 8)
        for (const across of [12, 35, 50, 65, 88]) {
          const at = placeAt(shape, down, across);
          const [[foundDown, foundAcross]] = keysOf(wayOver(shape, `${at.x},${at.y}`)) as [
            readonly [number, number],
          ];
          // Where a finger bends, two cuts can go through one point. Then either of them will do.
          const found = placeAt(shape, foundDown, foundAcross);
          expect(far(found, at), `${name} ${down}/${across}`).toBeLessThan(2.5);
        }
  });

  it('knows how far down and how far across a line goes', () => {
    const [from, to] = keysOf(wayOver(BAR, '50,20 150,0'));
    expect(from![0]).toBeCloseTo(25, 0);
    expect(from![1]).toBeCloseTo(50, 0);
    expect(to![0]).toBeCloseTo(75, 0);
    expect(to![1]).toBeCloseTo(0, 0);
  });

  it('lets a line go straight across, or a little back up the limb', () => {
    const keys = keysOf(wayOver(BAR, '110,0 90,40', true));
    expect(keys[1]![0]).toBeLessThan(keys[0]![0]);
    expect(keys.map(([, across]) => Math.round(across))).toEqual([0, 100]);
  });

  it('puts what crosses a limb where it was drawn, between two rows as well', () => {
    const figure = new Figure(MAC, HAND);
    const { stand } = HAND.bodiesIn(MAC)[0]!;
    const { box } = figure.scene;
    let seen = 0;
    laidIn(figure).forEach((cables, limb) => {
      const shape = Object.values(LIMBS)[limb]!;
      for (const cable of cables.filter(({ spec }) => spec.crosses)) {
        const line = [...cable.rows.keys()].map((i) => ({
          ...placeIn(figure.scene, cable, i),
          half: 1,
        }));
        for (const [down, across] of keysOf(cable.spec.way)) {
          const { x, y } = placeAt(shape, down, across);
          const at = {
            x: stand.x + (x / SHEET) * stand.scale - box.x,
            y: stand.y + (y / SHEET) * stand.scale - box.y,
          };
          seen++;
          expect(covered(at, line) / stand.scale, `${limb} ${cable.spec.way}`).toBeLessThan(0.1);
        }
      }
    });
    expect(seen).toBeGreaterThan(40);
  });

  it('turns at its joint, with its tip, and leaves alone what is above that', () => {
    const limb = onSheet(BAR);
    limb.bend({ ...rest, flex: 90 });
    const [first, last] = [0, ROWS - 1];
    expect([limb.middleX[first], limb.middleY[first]]).toEqual([0, 20]);
    // Its end was 100 pixels to the right of the joint and is now as far from it, above or below.
    expect(limb.middleX[last]).toBeCloseTo(100, 5);
    expect(Math.abs(limb.middleY[last]! - 20)).toBeCloseTo(100, 5);
    const [tip] = limb.toes;
    expect(far(tip!, { x: limb.middleX[last]!, y: limb.middleY[last]! })).toBeCloseTo(0, 5);
    expect(tip!.alongX).toBeCloseTo(0, 5);
    expect(Math.sign(tip!.alongY)).toBe(Math.sign(limb.middleY[last]! - 20));
  });

  it('needs as many points on both edges', () => {
    const edges = ['0,0 10,0', '0,10 5,10 10,10'] as const;
    expect(() => flat({ edges, size: 1, reach: () => 1, lively: () => 1 })).toThrow(RangeError);
  });
});
