import { describe, expect, it } from 'vitest';
import { rippleOf, STILL, TURN, waveOf, type Movement } from './dance.ts';
import type { Design } from './design.ts';
import { Figure } from './figure.ts';
import { FIGURES } from './figures.ts';
import { ONE_LEG } from './one-leg.ts';
import { CABLES, PARTS, PIECE, POINT, STYLE, type Scene } from './scene.ts';
import {
  danceAt,
  extentOf,
  outlineOf,
  pointsOf,
  sharpestOf,
  MAC,
  marksOf,
  PHONE,
  play,
  ROOMS,
  SILENCE,
  Strikes,
  TIGHT_ROOMS,
  toesOf,
} from './testing.ts';

/** A figure that has gone at once to one movement, without a sound. */
function posed(
  room: (typeof ROOMS)[number],
  movement: Partial<Movement>,
  design: Design = ONE_LEG,
): Figure {
  const figure = new Figure(room, design);
  figure.move({ ...STILL, energy: 1, ...movement }, SILENCE, 0);
  return figure;
}
/** As far to one side, and as far up, as a figure ever goes: those that turn and tap, and those that move their feet. */
const FURTHEST: readonly Partial<Movement>[] = [-1, 0, 1].flatMap((side) =>
  [0, 1].map((up) => ({ turn: side * TURN, roll: side, lift: up, nod: up, slowNod: up })),
);

function expectInside(scene: Scene, room: (typeof ROOMS)[number], sparesWords = true): void {
  const { box } = scene;
  const marks = marksOf(scene);
  const across = (sign: 1 | -1) => extentOf(marks.map(({ x, half }) => x + sign * half));
  const up = (sign: 1 | -1) => extentOf(marks.map(({ y, half }) => y + sign * half));
  // Neither the room nor the canvas cuts anything.
  expect(across(-1).from).toBeGreaterThan(Math.max(0, box.x));
  expect(across(1).to).toBeLessThan(Math.min(room.width, box.x + box.width));
  expect(up(-1).from).toBeGreaterThan(Math.max(0, box.y));
  expect(up(1).to).toBeLessThan(Math.min(room.height, box.y + box.height));
  if (!sparesWords) return;
  const besideWords = marks.filter(({ y }) => y > room.handle + 10 && y < room.handle + 88);
  // The lines that a strike throws off are held right there.
  expect(extentOf(besideWords.map(({ x, half }) => x + half)).to).toBeLessThan(
    room.width / 2 + 10.01,
  );
}

const EVERYWHERE = FIGURES.flatMap(({ label, design }) =>
  ROOMS.map((room) => ({ label, on: room.on, room, design })),
);
describe.each(EVERYWHERE)('$label on $on', ({ room, design }) => {
  it('fits however it moves, and leaves free what the words of the pad need', () => {
    for (const movement of FURTHEST)
      expectInside(posed(room, movement, design).scene, room, design.sparesWords);
  });

  it('fits with the strongest wave, the strongest sound and its loose cables thrown the furthest', () => {
    // At this pace the loose cables swing further with each strike.
    for (const everyS of [0.47, 0.95]) {
      const figure = new Figure(room, design);
      play(figure, new Strikes(everyS), 4, (nowS) => {
        if (Math.round(nowS * 60) % 6 === 0) expectInside(figure.scene, room, design.sparesWords);
      });
    }
  });

  it('is as high as the page or as wide, and stands in the middle of it', () => {
    const marks = marksOf(posed(room, {}, design).scene);
    const [across, up] = [extentOf(marks.map(({ x }) => x)), extentOf(marks.map(({ y }) => y))];
    // At rest it is not as wide, as the lower leg on top swings out to the right and needs room there.
    const isWide = !design.sparesWords && across.to - across.from > 0.8 * room.width;
    if (!isWide) expect(up.to - up.from).toBeGreaterThan(0.87 * room.height);
    expect(Math.abs((across.from + across.to) / 2 - room.width / 2)).toBeLessThan(
      0.08 * room.width,
    );
  });

  it('has lines that can still be seen, fine and strong ones', () => {
    const { styles, pieces } = posed(room, {}, design).scene;
    const halves = [];
    for (let i = 1; i < pieces.length; i += PIECE)
      if (styles[pieces[i]! * STYLE]! < PARTS.jack) halves.push(styles[pieces[i]! * STYLE + 1]!);
    const { from, to } = extentOf(halves);
    expect(2 * from).toBeGreaterThanOrEqual(0.45);
    expect(to).toBeGreaterThan(4 * from);
  });

  it('gives the painter only what is there', () => {
    const { points, styles, pieces } = new Figure(room, design).scene;
    expect(points.length / POINT).toBeLessThan(65_536);
    for (let i = 0; i < pieces.length; i += PIECE) {
      const [first, style] = [pieces[i]!, pieces[i + 1]!];
      expect(style).toBeLessThan(styles.length / STYLE);
      const takes = styles[style * STYLE]! < PARTS.jack ? 4 : 2;
      expect(first + takes).toBeLessThanOrEqual(points.length / POINT);
    }
  });
});

describe.each(FIGURES)('$label', ({ design }) => {
  it.each(TIGHT_ROOMS)('fits through a whole mix on $on', (room) => {
    const figure = new Figure(room, design);
    const movementAt = (nowS: number) => ({
      ...danceAt(2 * nowS),
      ...{ next: danceAt(2 * nowS, 'saints').live, mixed: Math.min(1, nowS / 6) },
    });
    const look = (nowS: number) => {
      if (Math.round(nowS * 60) % 6 === 0) expectInside(figure.scene, room, design.sparesWords);
    };
    play(figure, new Strikes(0.5), 6.5, look, { movementAt });
  });

  it('keeps its toes in a high window on a large screen, where they swing the furthest', () => {
    const room = { width: 1200, height: 2200, handle: 1430 };
    const figure = new Figure(room, design);
    play(figure, new Strikes(0.5), 8, () => {
      const across = marksOf(figure.scene).flatMap(({ x, half }) => [x - half, x + half]);
      const { from, to } = extentOf(across);
      expect(from).toBeGreaterThan(0);
      expect(to).toBeLessThan(room.width);
    });
  });

  it('has more cables on a Mac than on a phone', () => {
    const cables = (room: (typeof ROOMS)[number]) => {
      const { styles } = new Figure(room, design).scene;
      return Array.from({ length: styles.length / STYLE }, (_, i) => styles[i * STYLE]!).filter(
        (kind) => kind < PARTS.jack,
      ).length;
    };
    expect(cables(PHONE)).toBeGreaterThan(40);
    expect(cables(MAC)).toBeGreaterThan(cables(PHONE) + 10);
  });
});

it('stays large in a window beside another one, where it has no room beside the words', () => {
  for (const room of [
    { width: 320, height: 904, handle: 584 },
    { width: 320, height: 1060, handle: 662 },
    { width: 375, height: 1074, handle: 669 },
  ]) {
    const figure = new Figure(room);
    const up = extentOf(marksOf(figure.scene).map(({ y }) => y));
    expect(up.to - up.from).toBeGreaterThan(1.5 * room.width);
    for (const turn of [-TURN, 0, TURN]) {
      figure.move({ ...STILL, energy: 1, turn, lift: 1 }, SILENCE, 0);
      const across = extentOf(marksOf(figure.scene).map(({ x }) => x));
      expect(across.from).toBeGreaterThan(0);
      expect(across.to).toBeLessThan(room.width);
    }
  }
});

describe('the leg', () => {
  it('has five plugs for toes, the big one first', () => {
    const halves = toesOf(new Figure(PHONE).scene).map(({ half }) => half);
    expect(halves).toHaveLength(5);
    expect(halves).toEqual([...halves].sort((a, b) => b - a));
  });

  it('can be seen to turn, to one side and to the other', () => {
    /** How far the big toe is to the right of the little one, in pixels. */
    const fan = (turn: number) => {
      const toes = toesOf(posed(PHONE, { turn }).scene);
      return toes[0]!.x - toes[4]!.x;
    };
    expect(fan(0) - fan(-TURN)).toBeGreaterThan(12);
    expect(fan(TURN) - fan(0)).toBeGreaterThan(12);
  });

  it('lifts the toes for a tap, and holds them still in a wave', () => {
    const still = toesOf(posed(PHONE, {}).scene);
    for (const [toe, { y }] of toesOf(posed(PHONE, { lift: 1 }).scene).entries())
      expect(y).toBeLessThan(still[toe]!.y - 3);
    const live = rippleOf(waveOf('toccata'), 0.3, () => 1);
    expect(toesOf(posed(PHONE, { live }).scene)).toEqual(still);
  });

  it('lets no other cable lie on its outline, and none on a plug', () => {
    const { styles, pieces } = posed(MAC, {}).scene;
    const kinds = Array.from(
      { length: pieces.length / PIECE },
      (_, i) => styles[pieces[i * PIECE + 1]! * STYLE]!,
    );
    // From back to front: all others, the two cables of the outline, and then only plugs.
    const lastOf = (kind: number) => kinds.lastIndexOf(kind);
    expect(lastOf(CABLES.strong)).toBeGreaterThan(
      Math.max(lastOf(CABLES.plain), lastOf(CABLES.rope), lastOf(CABLES.braid)),
    );
    expect(kinds.length - lastOf(CABLES.strong)).toBeGreaterThan(20);
  });

  it('has a round heel that stands out, and no corner in its outline', () => {
    /** How far the heel stands out over a straight line from the hollow above it to the sole, in pixels. */
    const heelOf = (line: ReturnType<typeof pointsOf>) => {
      const to = line.at(-1)!;
      const hollows = line.slice(Math.round(0.65 * line.length), Math.round(0.8 * line.length));
      const standsOut = hollows.map((from, i) => {
        const [x, y] = [to.x - from.x, to.y - from.y];
        const after = line.slice(Math.round(0.65 * line.length) + i);
        return (
          extentOf(after.map((at) => (at.x - from.x) * y - (at.y - from.y) * x)).to /
          Math.hypot(x, y)
        );
      });
      return extentOf(standsOut).to;
    };
    for (const room of [PHONE, MAC])
      for (const turn of [-TURN, 0, TURN]) {
        const { scene } = posed(room, { turn });
        const line = pointsOf(scene, outlineOf(scene)[1]!);
        expect(heelOf(line)).toBeGreaterThan(18);
        expect(sharpestOf(line)).toBeLessThan(25);
      }
  });

  it('has its strong cables where the camera sees the edge, from every side', () => {
    for (const turn of [-TURN, 0, TURN]) {
      const { scene } = posed(MAC, { turn });
      const kindOf = (style: number) => scene.styles[style * STYLE]!;
      const marks = marksOf(scene).filter(({ style }) => kindOf(style) < PARTS.jack);
      const strong = marks.filter(({ style }) => kindOf(style) === CABLES.strong);
      // Behind the leg hang the loose cables, which are plain ones.
      const woven = marks.filter(({ style }) => kindOf(style) !== CABLES.plain);
      for (let y = 0.2 * MAC.height; y < 0.75 * MAC.height; y += 12) {
        const at = (of: typeof marks) =>
          extentOf(of.filter((mark) => Math.abs(mark.y - y) < 12).map(({ x }) => x));
        expect(at(strong).from).toBeLessThan(at(marks).from + 12);
        expect(at(strong).to).toBeGreaterThan(at(woven).to - 12);
      }
    }
  });
});
