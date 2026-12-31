import { describe, expect, it } from 'vitest';
import { rippleOf, STILL, TURN, waveOf } from './dance.ts';
import { Figure } from './figure.ts';
import { FIGURES } from './figures.ts';
import { CABLES, PARTS, PIECE, STYLE } from './scene.ts';
import {
  edgesOf,
  extentOf,
  outlineOf,
  pointsOf,
  sharpestOf,
  MAC,
  marksOf,
  PHONE,
  play,
  pose,
  posed,
  ROOMS,
  SILENCE,
  Strikes,
  toesOf,
} from './testing.ts';

// What each figure does in every room is in `in-rooms.ts`, and a mix at the edges in `mix-edges.test.ts`.

describe.each(FIGURES)('$label', ({ design }) => {
  it('keeps its toes in a high window on a large screen, where they swing the furthest', () => {
    const room = { width: 1200, height: 2200, handle: 1430 };
    const figure = new Figure(room, design);
    play(figure, new Strikes(0.5), 8, () => {
      const { left, right } = edgesOf(figure.scene);
      expect(left).toBeGreaterThan(0);
      expect(right).toBeLessThan(room.width);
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

  it('is the same in a pose that it goes to at once as a new one there, so tests of poses can share one that never danced', () => {
    const figure = new Figure(PHONE, design);
    for (const movement of [{ turn: TURN, roll: 1, lift: 1, nod: 1, slowNod: 1 }, {}]) {
      pose(figure, movement);
      expect(figure.scene.points).toEqual(posed(PHONE, movement, design).scene.points);
    }
    // After a dance its loose cables are elsewhere, so it can no longer stand in for a new one.
    play(figure, new Strikes(0.5), 0.5);
    const before = figure.scene.points.slice();
    expect(() => pose(figure)).toThrow('has danced');
    expect(figure.scene.points).toEqual(before);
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
