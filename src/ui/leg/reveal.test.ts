import { describe, expect, it } from 'vitest';
import { Change } from './change.ts';
import { STILL, type Movement } from './dance.ts';
import { Figure } from './figure.ts';
import { FIGURES } from './figures.ts';
import { HAND } from './hand.ts';
import { PARTS, PIECE, POINT, SKIN, STYLE, type Scene } from './scene.ts';
import { PLACES } from './shape.ts';
import {
  danceAt,
  extentOf,
  laidIn,
  MAC,
  PHONE,
  placeIn,
  ROOMS,
  SILENCE,
  Strikes,
} from './testing.ts';

/** What shows, with how wide it is and how far down: every point of a cable and every plug. Skin has the colour of the page. */
function visibleIn({ points, styles, pieces }: Scene) {
  const seen: { x: number; y: number; wide: number }[] = [];
  for (let i = 0; i < pieces.length; i += PIECE) {
    const at = pieces[i]! * POINT;
    const kind = styles[pieces[i + 1]! * STYLE]!;
    const [x, y] = [points[at]!, points[at + 1]!];
    if (kind === SKIN) continue;
    // A piece of a cable goes from its second point to its third, and all four bend it.
    for (let k = 0; k < (kind >= PARTS.jack ? 1 : 4); k++) {
      const wide = kind >= PARTS.jack ? points[at + POINT]! : points[at + k * POINT + 2]!;
      if (wide > 0) seen.push({ x, y, wide });
    }
  }
  return seen;
}
const inMix = (nowS: number) => ({
  ...danceAt(2 * nowS),
  next: danceAt(2 * nowS, 'saints').live,
  ...{ mixed: Math.min(0.99, nowS / 4), mix: 'saints' },
});
const widths = (scene: Scene) => visibleIn(scene).reduce((sum, { wide }) => sum + wide, 0);

/** How much of each cable, for each of its points, and of each plug is there, against a figure that is whole. */
function sharesOf(figure: Figure, whole: Figure) {
  const shareAt = (value: number) => {
    const all = whole.scene.points[value]!;
    return all > 0 ? figure.scene.points[value]! / all : null;
  };
  return figure['limbs'].map(({ cables, plugs, toeCables }) => ({
    cables: new Map(
      cables.map((cable) => [
        cable,
        Array.from({ length: cable.count }, (_, i) => shareAt((cable.first + i) * POINT + 2)),
      ]),
    ),
    plugs: plugs.parts.map((part, i) => ({
      ...part,
      on: part.cable ?? toeCables[part.toe]!,
      share: shareAt((plugs.firstPoint + 2 * i) * POINT + 4),
    })),
  }));
}
const WAYS = [0.15, 0.3, 0.45, 0.6, 0.8, 1.2, 1.4, 1.6, 1.8, 1.95];

describe.each(FIGURES.map(({ label, design }) => [label, design] as const))('%s', (_, design) => {
  it('has nothing to see before it comes and after it has gone, also in a mix', () => {
    for (const room of [PHONE, MAC])
      for (const movementAt of [(nowS: number) => danceAt(2 * nowS), inMix]) {
        const figure = new Figure(room, design, 0);
        expect(visibleIn(figure.scene)).toEqual([]);
        const ears = new Strikes(0.5);
        for (let i = 1; i <= 120; i++) {
          ears.nowS = i / 60;
          figure.move(movementAt(i / 60), ears, 1 / 60, i % 2 ? 0 : 2);
          expect(visibleIn(figure.scene)).toEqual([]);
        }
      }
  });

  it('comes from the hip to the toes, or from the wrist to all ends, and goes the same way', () => {
    const figure = new Figure(MAC, design);
    const { height } = figure.scene.box;
    const [wrist] = figure['limbs'][0]!.outline;
    const { x: fromX, y: fromY } = placeIn(figure.scene, wrist, wrist.rows.length >> 2);
    /** How far a place is from where the figure begins, as a share of its height. */
    const farOf = ({ x, y }: { x: number; y: number }) =>
      (design === HAND ? Math.hypot(x - fromX, y - fromY) : y) / height;
    const whole = widths(figure.scene);
    let nowS = 0;
    const lookAt = (way: number) => {
      figure.move(danceAt(2 * (nowS += 1e-3)), SILENCE, 1e-3, way);
      const { from, to } = extentOf(visibleIn(figure.scene).map(farOf));
      return { from, to, much: widths(figure.scene) / whole };
    };
    expect(lookAt(0.3).to).toBeLessThan(0.6);
    expect(lookAt(1.7).from).toBeGreaterThan(0.2);
    let before = 0;
    for (let way = 0.05; way < 1; way += 0.05) {
      const { much } = lookAt(way);
      expect(much).toBeGreaterThanOrEqual(before - 0.01);
      before = much;
    }
    expect(before).toBeGreaterThan(0.8);
    for (let way = 1; way <= 2; way += 0.05) {
      const { much } = lookAt(way);
      expect(much).toBeLessThanOrEqual(before + 0.2);
      before = much;
    }
    expect(before).toBeLessThan(0.05);
  });

  it('is the same afterwards as if it had always been there', () => {
    const [came, was] = [new Figure(PHONE, design, 0), new Figure(PHONE, design)];
    const ears = new Strikes(0.5);
    for (let i = 1; i <= 60; i++) {
      ears.nowS = i / 60;
      came.move(danceAt(i / 30), ears, 1 / 60, Math.min(1, i / 40));
      was.move(danceAt(i / 30), ears, 1 / 60);
    }
    expect(came.scene.points).toEqual(was.scene.points);
  });

  it('can come and go while nothing plays', () => {
    const figure = new Figure(PHONE, design);
    const rest = figure.scene.points.slice();
    figure.move(STILL, SILENCE, 1 / 60, 1.5);
    expect(widths(figure.scene)).toBeLessThan(0.8 * widths({ ...figure.scene, points: rest }));
    figure.move(STILL, SILENCE, 1 / 60, 2);
    expect(visibleIn(figure.scene)).toEqual([]);
    for (let i = 0; i < 60; i++) figure.move(STILL, SILENCE, 1 / 60, 1);
    expect(figure.atRest).toBe(true);
    expect(visibleIn(figure.scene).length).toBeGreaterThan(1000);
  });

  it('is the whole figure with a part of its lines, and nothing shows that is hidden otherwise', () => {
    /** A short dance, so that nothing is where it rests. */
    const dance = (figure: Figure, movementAt: (nowS: number) => Movement, way?: number) => {
      for (let nowS = 0.5; nowS < 0.6; nowS += 0.02)
        figure.move(movementAt(nowS), SILENCE, 0.02, way);
      return figure;
    };
    for (const movementAt of [(nowS: number) => danceAt(2 * nowS), inMix]) {
      // The whole one is the same for every way, and nothing changes it afterwards.
      const whole = dance(new Figure(PHONE, design), movementAt);
      const { points, styles, pieces } = whole.scene;
      for (const way of WAYS) {
        const figure = dance(new Figure(PHONE, design, way), movementAt, way);
        // The skin hides the same as ever.
        for (let i = 0; i < pieces.length; i += PIECE) {
          if (styles[pieces[i + 1]! * STYLE] !== SKIN) continue;
          const [from, to] = [pieces[i]! * POINT, (pieces[i]! + 2) * POINT];
          expect(figure.scene.points.slice(from, to)).toEqual(points.slice(from, to));
        }
        for (const { cables, plugs } of sharesOf(figure, whole)) {
          let [least, most, outOfOrder] = [Infinity, -Infinity, 0];
          for (const shares of cables.values()) {
            // The part that is there begins at the hip, or ends at the toes.
            const seen = shares.filter((share) => share !== null);
            const inOrder = [...seen].sort((a, b) => (way < 1 ? b - a : a - b));
            seen.forEach((share, i) => {
              least = Math.min(least, share);
              most = Math.max(most, share);
              outOfOrder = Math.max(outOfOrder, Math.abs(share - inOrder[i]!));
            });
          }
          expect(least).toBeGreaterThanOrEqual(0);
          expect(most).toBeLessThanOrEqual(1);
          expect(outOfOrder).toBeLessThan(0.5e-4);
          // And each plug is there as far as its cable is at that place.
          for (const { on, at, cable, share } of plugs) {
            if (share === null) continue;
            const broken = whole.scene.styles[on.id * STYLE + 5]!;
            const place = !cable
              ? on.count - 1
              : at < 0
                ? on.along.findIndex((s) => s >= broken)
                : at;
            const near = [place - 1, place, place + 1].flatMap((i) => cables.get(on)![i] ?? []);
            if (!near.length) continue;
            expect(share).toBeGreaterThanOrEqual(Math.min(...near) - 0.01);
            expect(share).toBeLessThanOrEqual(Math.max(...near) + 0.01);
          }
        }
      }
    }
  });

  it('comes and goes without a jump, on the largest screens too', () => {
    for (const room of [PHONE, MAC, ROOMS[11]]) {
      const [figure, whole] = [new Figure(room, design), new Figure(room, design)];
      const change = new Change<string>('this', 0);
      const there = () =>
        sharesOf(figure, whole).flatMap(({ cables, plugs }) => [
          ...[...cables.values()].flat(),
          ...plugs.map(({ share }) => share),
        ]);
      change.choose('the same again', 0);
      let before = there();
      for (let nowMs = 0; nowMs < 1300; nowMs += 1000 / 60) {
        change.step(nowMs);
        for (const [one, way] of [[figure, change.way] as const, [whole, 1] as const])
          one.move(danceAt(nowMs / 500), SILENCE, 1 / 60, way);
        const now = there();
        const jumps = now.map((share, i) => Math.abs((share ?? 0) - (before[i] ?? share ?? 0)));
        expect(jumps.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(0.6);
        before = now;
      }
      expect(change.way).toBe(1);
    }
  });

  it('has no straight front, as some cables are behind the others', () => {
    const figure = new Figure(PHONE, design, 0.5);
    const { points } = figure.scene;
    /** How far down the leg each cable is there, of those that the front has not left yet. */
    const ends = laidIn(figure).flatMap((cables) =>
      cables.flatMap(({ first, count, rows }) => {
        const shows = Array.from({ length: count }, (_, i) => points[(first + i) * POINT + 2]! > 0);
        const last = shows.lastIndexOf(true);
        return last > 0 && last < count - 1 && last < rows.length ? [PLACES[rows[last]!]!] : [];
      }),
    );
    expect(ends.length).toBeGreaterThan(5);
    expect(Math.max(...ends) - Math.min(...ends)).toBeGreaterThan(0.1);
  });
});
