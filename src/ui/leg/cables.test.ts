import { describe, expect, it } from 'vitest';
import { Body } from './body.ts';
import { COMPOSITION, keysOf, type Spec } from './cables.ts';
import { FULL_TURN, TURN } from './dance.ts';
import { Figure } from './figure.ts';
import { layCables } from './lay.ts';
import { PARTS, PIECE, POINT, REACHES, STYLE, type Scene } from './scene.ts';
import { standIn } from './stand.ts';
import { danceAt, extentOf, MAC, outlineOf, PHONE, play, pointsOf, Strikes } from './testing.ts';

type Line = readonly { readonly x: number; readonly y: number; readonly half: number }[];

/** A dance in which the leg turns all the way to both sides, with a wave and a strike twice a second. */
const TURNS_S = 6;
const movementAt = (nowS: number) => ({
  ...danceAt(2 * nowS),
  turn: TURN * Math.sin((FULL_TURN * nowS) / TURNS_S),
});
const watch = (figure: Figure, look: () => void) =>
  play(figure, new Strikes(0.5), TURNS_S, look, { movementAt });

/** How far a point is from the middle of a line, against half the width of the line there. */
function covered({ x, y }: { x: number; y: number }, line: Line): number {
  const shares = line.slice(1).map((to, i) => {
    const from = line[i]!;
    const [downX, downY] = [to.x - from.x, to.y - from.y];
    const along = ((x - from.x) * downX + (y - from.y) * downY) / (downX ** 2 + downY ** 2 || 1);
    const share = Math.min(1, Math.max(0, along));
    return Math.hypot(x - from.x - share * downX, y - from.y - share * downY) / from.half;
  });
  return extentOf(shares).from;
}

const cablesIn = ({ styles }: Scene) =>
  styles.filter((kind, i) => i % STYLE === 0 && kind < PARTS.jack).length;

/** The first and the last point of a cable. */
function endsOf({ points, pieces }: Scene, style: number) {
  const of = Array.from(pieces).filter((_, i) => i % PIECE === 0 && pieces[i + 1] === style);
  const at = (point: number) => ({ x: points[point * POINT]!, y: points[point * POINT + 1]! });
  return { start: at(of[0]! + 1), end: at(of.at(-1)! + 2) };
}

/** The plugs in front of the outline that are no toes. */
function plugsOf({ points, styles, pieces }: Scene) {
  const plugs = [];
  for (let i = 0; i < pieces.length; i += PIECE) {
    const kind = styles[pieces[i + 1]! * STYLE]!;
    const name = (['jack', 'usb', 'pins'] as const).find((plug) => PARTS[plug] === kind);
    const at = pieces[i]! * POINT;
    if (!name || points[at + 4] === 0) continue;
    const [x, y, wayX, wayY, half] = points.subarray(at, at + 5) as unknown as number[];
    plugs.push({ x: x!, y: y!, wayX: wayX!, wayY: wayY!, half: half!, long: REACHES[name] });
  }
  return plugs;
}

describe('the composition', () => {
  it('has no wire that stops in the open: a plug, the outline or another cable hides its end', () => {
    const isEdge = (across: number) => across <= 0 || across >= 100;
    for (const { kind, way, top, end, toe, startsUnder, endsUnder, hangs } of COMPOSITION) {
      if (kind !== 'middle') continue;
      const keys = keysOf(way);
      expect(top || startsUnder || isEdge(keys[0]![1]), `the start of ${way}`).toBeTruthy();
      const isHeld = end || endsUnder || hangs || toe !== undefined;
      expect(isHeld || isEdge(keys.at(-1)![1]), `the end of ${way}`).toBeTruthy();
    }
  });

  it('keeps such an end under its cover, however both swing', () => {
    // In this window of a Mac all cables have room, so they have the same numbers in the scene.
    const room = { width: 1440, height: 739, handle: 648 };
    const figure = new Figure(room);
    const cables = layCables(new Body(standIn(room, room.handle)), COMPOSITION, () => []);
    expect(cablesIn(figure.scene)).toBe(cables.length);
    const idOf = (spec: Spec) => cables.find((cable) => cable.spec === spec)!.id;
    const hidden = COMPOSITION.flatMap((spec) => [
      ...(spec.startsUnder
        ? [{ id: idOf(spec), side: 'start' as const, cover: idOf(spec.startsUnder) }]
        : []),
      ...(spec.endsUnder
        ? [{ id: idOf(spec), side: 'end' as const, cover: idOf(spec.endsUnder) }]
        : []),
    ]);
    expect(hidden.length).toBeGreaterThan(5);
    watch(figure, () => {
      for (const { id, side, cover } of hidden) {
        const line = pointsOf(figure.scene, cover);
        // The list goes as far as the last point but one.
        const whole = [...line, { ...line.at(-1)!, ...endsOf(figure.scene, cover).end }];
        expect(covered(endsOf(figure.scene, id)[side], whole)).toBeLessThan(1);
      }
    });
  });

  it('has no plug on its outline, from no side and in no wave', () => {
    for (const room of [MAC, PHONE]) {
      const { scene } = new Figure(room);
      const figure = new Figure(room);
      expect(plugsOf(scene).length).toBeGreaterThan(4);
      watch(figure, () => {
        const lines = outlineOf(figure.scene).map((style) => pointsOf(figure.scene, style));
        for (const { x, y, wayX, wayY, half, long } of plugsOf(figure.scene))
          for (const share of [0, 0.25, 0.5]) {
            const far = share * long * 2 * half;
            for (const line of lines)
              expect(covered({ x: x + wayX * far, y: y + wayY * far }, line)).toBeGreaterThan(1);
          }
      });
    }
  });
});
