// What lies in front of what: the crossed legs hide each other, and no cable may show where one layer ends.
import { describe, expect, it } from 'vitest';
import type { Spec } from './cables.ts';
import { CROSSED_LEGS } from './crossed-legs.ts';
import { Figure } from './figure.ts';
import { FIGURES } from './figures.ts';
import { PARTS, PIECE, POINT, SKIN, STYLE, type Scene } from './scene.ts';
import { PLACES } from './shape.ts';
import {
  covered,
  danceAt,
  laidIn,
  MAC,
  PHONE,
  placeIn,
  play,
  Strikes,
  strongIn,
} from './testing.ts';

type Spot = { readonly x: number; readonly y: number };

/** All pieces from back to front: which layer each is in, its first point and its style. The skin begins a layer. */
function piecesOf({ pieces, styles }: Scene) {
  const all = [];
  let [layer, wasSkin] = [0, false];
  for (let i = 0; i < pieces.length; i += PIECE) {
    const [first, style] = [pieces[i]!, pieces[i + 1]!];
    const kind = styles[style * STYLE]!;
    if (kind === SKIN && !wasSkin) layer++;
    wasSkin = kind === SKIN;
    all.push({ layer, first, style, kind });
  }
  return all;
}

/** The corners of each piece of skin in a layer, one after the other around it. */
const skinIn = (scene: Scene, layer: number) =>
  piecesOf(scene)
    .filter((piece) => piece.kind === SKIN && piece.layer === layer)
    .map(({ first }) => {
      const at = (point: number, side: number): Spot => ({
        x: scene.points[(first + point) * POINT + 2 * side]!,
        y: scene.points[(first + point) * POINT + 2 * side + 1]!,
      });
      return [at(0, 0), at(0, 1), at(1, 1), at(1, 0)] as const;
    });

/** Whether one of these pieces of skin is over a place. */
const isUnder = (skin: ReturnType<typeof skinIn>, { x, y }: Spot) =>
  skin.some((corners) => {
    let inside = false;
    corners.forEach((a, i) => {
      const b = corners[(i + 1) % corners.length]!;
      if (a.y > y !== b.y > y && x < a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y))
        inside = !inside;
    });
    return inside;
  });

/** The skin of the leg below, and of the knee and the shin on top, among the layers of the crossed legs. */
const [LOWER, UPPER] = [1, 2];

describe('the skin of the crossed legs', () => {
  it.each([PHONE, MAC])('goes with the cables that draw its edges, on $on', (room) => {
    const figure = new Figure(room, CROSSED_LEGS);
    const { scene } = figure;
    const outlines = [UPPER, LOWER].map((layer, leg) => ({
      layer,
      cables: CROSSED_LEGS.limbs[leg]!.outline.map((spec) =>
        laidIn(figure)[leg]!.find((cable) => cable.spec === spec)!,
      ),
    }));
    play(figure, new Strikes(0.5), 3, (nowS) => {
      if (Math.round(nowS * 60) % 6) return;
      for (const { layer, cables } of outlines) {
        const corners = skinIn(scene, layer).flat();
        for (const cable of cables)
          for (const [i, row] of cable.rows.entries()) {
            // Further up another leg covers it, and further down it goes to its toe.
            if (PLACES[row]! < 0.56 || PLACES[row]! > 0.9) continue;
            const { x, y } = placeIn(scene, cable, i);
            const near = corners.map((corner) => Math.hypot(corner.x - x, corner.y - y));
            expect(Math.min(...near), `${cable.spec.way} at ${PLACES[row]}`).toBeLessThan(0.01);
          }
      }
    });
  });

  it('is over the cables of the leg behind it', () => {
    const figure = new Figure(MAC, CROSSED_LEGS);
    const { scene } = figure;
    /** How many points of this cable the layer hides, at the least. */
    const hidden = [
      { leg: 0, isIt: ({ way }: Spec) => way === '3/0 36/0', layer: LOWER },
      { leg: 1, isIt: ({ way }: Spec) => way === '3/100 36/100', layer: UPPER },
      { leg: 1, isIt: ({ kind, toe }: Spec) => kind === 'rope' && toe === 2, layer: UPPER },
    ].map(({ leg, isIt, layer }) => ({
      ...{ layer, least: Infinity },
      cable: laidIn(figure)[leg]!.find(({ spec }) => isIt(spec)),
    }));
    play(figure, new Strikes(0.5), 3, (nowS) => {
      if (Math.round(nowS * 60) % 6) return;
      for (const one of hidden) {
        const skin = skinIn(scene, one.layer);
        const all = Array.from(one.cable!.rows, (_, i) => placeIn(scene, one.cable!, i));
        one.least = Math.min(one.least, all.filter((spot) => isUnder(skin, spot)).length);
      }
    });
    for (const { least, cable } of hidden) expect(least, cable!.spec.way).toBeGreaterThan(2);
  });

  it('hides the start of every strong cable that is not pointed there, however loud it is', () => {
    const figure = new Figure(MAC, CROSSED_LEGS);
    const { scene } = figure;
    const shin = laidIn(figure)[0]!.find(({ spec }) => spec === CROSSED_LEGS.limbs[0]!.outline[0])!;
    const blunt = laidIn(figure)
      .flatMap(strongIn)
      .filter(({ spec }) => !spec.thrown && !spec.tapers && !spec.top && !spec.startsUnder);
    expect(blunt.length).toBeGreaterThan(1);
    play(figure, new Strikes(0.5), 4, (nowS) => {
      if (Math.round(nowS * 60) % 3) return;
      const skin = skinIn(scene, UPPER);
      const edge = Array.from(shin.rows, (_, i) => placeIn(scene, shin, i));
      for (const cable of blunt) {
        const start = placeIn(scene, cable, 0);
        const isHidden = isUnder(skin, start) || covered(start, edge) < 1.05;
        expect(isHidden, `${cable.spec.way} after ${nowS} s`).toBe(true);
      }
    });
  });
});

describe('the loose cables of the leg below', () => {
  it('hang beside the leg on top and not behind it, as their plugs would come and go', () => {
    for (const room of [PHONE, MAC])
      for (const ears of [new Strikes(0.5), null]) {
        const figure = new Figure(room, CROSSED_LEGS);
        const { scene } = figure;
        const loose = laidIn(figure)[1]!.filter(({ spec }) => spec.hangs);
        expect(loose.length).toBeGreaterThan(1);
        play(figure, ears, 5, (nowS) => {
          if (Math.round(nowS * 60) % 3) return;
          const skin = skinIn(scene, UPPER);
          for (const cable of loose) {
            const end = placeIn(scene, cable, cable.count - 1);
            expect(isUnder(skin, end), `${cable.spec.way} after ${nowS} s`).toBe(false);
          }
        });
      }
  });
});

describe('where one layer goes over into the next', () => {
  it.each(FIGURES)('every cable of $label is whole', ({ design }) => {
    const figure = new Figure(MAC, design);
    const pieces = piecesOf(figure.scene);
    for (const { id, first, count, spec } of laidIn(figure).flat()) {
      const its = new Set(pieces.filter(({ style }) => style === id).map((piece) => piece.first));
      const all = Array.from({ length: count - 1 }, (_, i) => first - 1 + i);
      expect(
        [...its].sort((a, b) => a - b),
        spec.way,
      ).toEqual(all);
    }
  });

  it('a cable begins further up the higher it lies, or one below would show on top of it', () => {
    const figure = new Figure(MAC, CROSSED_LEGS);
    const pieces = piecesOf(figure.scene);
    const twice = laidIn(figure)[0]!
      .filter(({ spec }) => !spec.thrown)
      .map(({ id }) => {
        const its = pieces.filter(({ style }) => style === id).map(({ first }) => first);
        return its.length - new Set(its).size;
      })
      .filter((many) => many > 0);
    expect(twice.length).toBeGreaterThan(5);
    expect(twice).toEqual(twice.map((_, i) => i + 1));
  });

  it('a plug that runs down a cable is in the layer where that cable ends', () => {
    const figure = new Figure(MAC, CROSSED_LEGS);
    const { scene } = figure;
    const top = laidIn(figure)[0]!.filter(({ spec }) => spec.turn !== undefined && !spec.hangs);
    /** The layer of the last piece of each cable, and of the plugs that come to lie on it in a mix. */
    const lastOf = (id: number) => piecesOf(scene).findLast(({ style }) => style === id)!.layer;
    const early = top.filter(({ id }) => lastOf(id) === 0);
    expect(early.length).toBeGreaterThan(1);
    const seen = new Set<number>();
    const movementAt = (nowS: number) => ({
      ...danceAt(2 * nowS),
      ...{ next: danceAt(2 * nowS, 'saints').live, mixed: Math.min(1, nowS / 8) },
    });
    play(
      figure,
      new Strikes(0.5),
      8,
      () => {
        const plugs = piecesOf(scene).filter(({ kind, first }) => {
          return kind === PARTS.jack && scene.points[first * POINT + 4]! > 0;
        });
        for (const cable of early) {
          const line = Array.from(cable.rows, (_, i) => placeIn(scene, cable, i));
          const [from, to] = [5, 6].map((k) => scene.styles[cable.id * STYLE + k]!);
          if (from === to) continue;
          // A plug holds the end of the cable, so it lies right on its line.
          for (const { first, layer } of plugs) {
            const [x, y] = [scene.points[first * POINT]!, scene.points[first * POINT + 1]!];
            const near = Math.min(...line.map((at) => Math.hypot(at.x - x, at.y - y)));
            if (near > 1.5) continue;
            seen.add(cable.id);
            expect(layer, cable.spec.way).toBe(0);
          }
        }
      },
      { movementAt },
    );
    expect(seen.size).toBe(early.length);
  });
});
