// What every figure has to do in every room. Several files of tests share the figures, so that as many cores share the work.
import { describe, expect, it } from 'vitest';
import { TURN, type Movement } from './dance.ts';
import { Figure } from './figure.ts';
import { FIGURES } from './figures.ts';
import { HAND } from './hand.ts';
import { ONE_LEG } from './one-leg.ts';
import { PARTS, PIECE, POINT, STYLE } from './scene.ts';
import { extentOf, marksOf, play, pose, roomLeftIn, ROOMS, Strikes } from './testing.ts';

/** As far to one side, and as far up, as a figure ever goes: those that turn and tap, and those that move their feet. */
const FURTHEST: readonly Partial<Movement>[] = [-1, 0, 1].flatMap((side) =>
  [0, 1].map((up) => ({ turn: side * TURN, roll: side, lift: up, nod: up, slowNod: up })),
);

/** Neither the room nor the canvas cuts anything, and nothing lies on the words of the pad. */
export function expectInside(
  figure: Figure,
  room: (typeof ROOMS)[number],
  sparesWords: boolean,
  when = '',
): void {
  for (const [wall, left] of Object.entries(roomLeftIn(figure.scene, room, sparesWords)))
    expect(left, `room at ${wall}${when}`).toBeGreaterThan(0);
}

/**
 * So many files share the figures: `in-rooms-1.test.ts` and so on. Each hands over its own address, and its name says
 * which one it is: it takes every figure whose place in the list leaves that rest. So no edit to one of them can leave a
 * figure out or test one twice, while there are as many files as this says.
 */
const FILES = 3;

export function describeInRooms(address: string): void {
  // A runner may add a question to the address.
  const file = Number(/in-rooms-(\d+)\.test\.ts(?:[?#]|$)/.exec(address)?.[1]);
  if (!(file >= 1 && file <= FILES))
    throw new Error(
      `There are ${FILES} files of rooms, in-rooms-1.test.ts and so on, and this is ${address}`,
    );
  const figures = FIGURES.filter((_, i) => i % FILES === file - 1);
  const everywhere = figures.flatMap(({ label, design }) =>
    ROOMS.map((room) => ({ label, on: room.on, room, design })),
  );
  describe.each(everywhere)('$label on $on', ({ room, design }) => {
    /** One figure for all tests that only look at poses. */
    let standing: Figure | undefined;
    const posed = (movement: Partial<Movement> = {}) => {
      standing ??= new Figure(room, design);
      pose(standing, movement);
      return standing;
    };

    it('fits however it moves, and leaves free what the words of the pad need', () => {
      for (const movement of FURTHEST) expectInside(posed(movement), room, design.sparesWords);
    });

    it('fits with the strongest wave, the strongest sound and its loose cables thrown the furthest', () => {
      // At this pace the loose cables swing further with each strike.
      for (const everyS of [0.47, 0.95]) {
        const figure = new Figure(room, design);
        play(figure, new Strikes(everyS), 4, (nowS) => {
          if (Math.round(nowS * 60) % 6 === 0)
            expectInside(figure, room, design.sparesWords, ` after ${nowS} s`);
        });
      }
    });

    it('is as high as the page or as wide, and stands in the middle of it', () => {
      const marks = marksOf(posed().scene);
      const [across, up] = [extentOf(marks.map(({ x }) => x)), extentOf(marks.map(({ y }) => y))];
      // At rest it is not as wide, as the lower leg on top swings out to the right and needs room there.
      const isWide = design !== ONE_LEG && across.to - across.from > 0.8 * room.width;
      // The hand makes room for the names of the songs on an upright page.
      const high = design === HAND && room.height > room.width ? 0.62 : 0.87;
      if (!isWide) expect(up.to - up.from).toBeGreaterThan(high * room.height);
      expect(Math.abs((across.from + across.to) / 2 - room.width / 2)).toBeLessThan(
        0.08 * room.width,
      );
    });

    it('has lines that can still be seen, fine and strong ones', () => {
      const { styles, pieces } = posed().scene;
      const halves = [];
      for (let i = 1; i < pieces.length; i += PIECE)
        if (styles[pieces[i]! * STYLE]! < PARTS.jack) halves.push(styles[pieces[i]! * STYLE + 1]!);
      const { from, to } = extentOf(halves);
      expect(2 * from).toBeGreaterThanOrEqual(0.45);
      expect(to).toBeGreaterThan(4 * from);
    });

    it('gives the painter only what is there', () => {
      const { points, styles, pieces } = posed().scene;
      expect(points.length / POINT).toBeLessThan(65_536);
      /** The pieces whose style or whose points are not there. */
      const missing = [];
      for (let i = 0; i < pieces.length; i += PIECE) {
        const [first, style] = [pieces[i]!, pieces[i + 1]!];
        const takes = styles[style * STYLE]! < PARTS.jack ? 4 : 2;
        const isThere = style < styles.length / STYLE && first + takes <= points.length / POINT;
        if (!isThere) missing.push(i / PIECE);
      }
      expect(missing).toEqual([]);
    });
  });
}
