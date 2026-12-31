import { describe, expect, it } from 'vitest';
import { Body } from './body.ts';
import { COMPOSITION, keysOf, type Spec } from './cables.ts';
import { FULL_TURN, TURN } from './dance.ts';
import { Figure } from './figure.ts';
import { layCables } from './lay.ts';
import { PARTS, PIECE, POINT, REACHES, STYLE, type Scene } from './scene.ts';
import { standIn } from './stand.ts';
import { covered, danceAt, MAC, outlineOf, PHONE, play, pointsOf, Strikes } from './testing.ts';

/** A dance in which the leg turns all the way to both sides, with a wave and a strike twice a second. */
const TURNS_S = 6;
const movementAt = (nowS: number) => ({
  ...danceAt(2 * nowS),
  turn: TURN * Math.sin((FULL_TURN * nowS) / TURNS_S),
});
const watch = (figure: Figure, look: () => void) =>
  play(figure, new Strikes(0.5), TURNS_S, look, { movementAt });

const cablesIn = ({ styles }: Scene) =>
  styles.filter((kind, i) => i % STYLE === 0 && kind < PARTS.jack).length;

/** The first and the last point of a cable. Which pieces are its own never changes, so they are looked for once. */
const OWN = new WeakMap<Uint16Array, Map<number, readonly [first: number, last: number]>>();
function endsOf({ points, pieces }: Scene, style: number) {
  const known = OWN.get(pieces) ?? new Map<number, readonly [number, number]>();
  OWN.set(pieces, known);
  if (!known.has(style)) {
    const of = Array.from(pieces).filter((_, i) => i % PIECE === 0 && pieces[i + 1] === style);
    known.set(style, [of[0]!, of.at(-1)!]);
  }
  const [first, last] = known.get(style)!;
  const at = (point: number) => ({ x: points[point * POINT]!, y: points[point * POINT + 1]! });
  return { start: at(first + 1), end: at(last + 2) };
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
      const figure = new Figure(room);
      expect(plugsOf(figure.scene).length).toBeGreaterThan(4);
      /** How near a plug comes to the middle of the outline, in halves of its width there. */
      let nearest = Infinity;
      watch(figure, () => {
        const lines = outlineOf(figure.scene).map((style) => pointsOf(figure.scene, style));
        for (const { x, y, wayX, wayY, half, long } of plugsOf(figure.scene))
          for (const share of [0, 0.25, 0.5]) {
            const far = share * long * 2 * half;
            for (const line of lines)
              nearest = Math.min(nearest, covered({ x: x + wayX * far, y: y + wayY * far }, line));
          }
      });
      expect(nearest).toBeGreaterThan(1);
    }
  });
});
