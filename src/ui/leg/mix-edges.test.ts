// A mix at the edges: its plugs run down the cables and stand off the leg, so they come closer to the words, to the walls
// and to the edge of the canvas than anything else. Only in the rooms where that can fail, as these are long dances.
import { describe, expect, it } from 'vitest';
import { Figure } from './figure.ts';
import { FIGURES } from './figures.ts';
import { expectInside } from './in-rooms.ts';
import { danceAt, EDGE_ROOMS, edgesOf, play, Strikes, TIGHT_ROOMS } from './testing.ts';

/** A mix that takes so long. */
const mixOver = (seconds: number) => (nowS: number) => ({
  ...danceAt(2 * nowS),
  ...{ next: danceAt(2 * nowS, 'saints').live, mixed: Math.min(1, nowS / seconds) },
});

describe.each(FIGURES)('$label', ({ design }) => {
  it.each(TIGHT_ROOMS)('fits through a whole mix on $on', (room) => {
    const figure = new Figure(room, design);
    const look = (nowS: number) => {
      if (Math.round(nowS * 60) % 6 === 0)
        expectInside(figure, room, design.sparesWords, ` after ${nowS} s`);
    };
    play(figure, new Strikes(0.5), 6.5, look, { movementAt: mixOver(6) });
  });
});

describe('a mix', () => {
  it.each(EDGE_ROOMS)('cuts no plug off at the edge of what is painted, on $on', (room) => {
    const figure = new Figure(room);
    const { scene } = figure;
    const { x, y, width, height } = scene.box;
    let [left, right, bottom] = [Infinity, -Infinity, -Infinity];
    const look = () => {
      const now = edgesOf(scene);
      left = Math.min(left, now.left);
      right = Math.max(right, now.right);
      bottom = Math.max(bottom, now.bottom);
    };
    // As long as a mix may be, as the leg is in another position each time that a plug runs round the heel.
    play(figure, new Strikes(0.5), 32, look, { movementAt: mixOver(32), perSecond: 30 });
    expect(left).toBeGreaterThanOrEqual(x);
    expect(right).toBeLessThanOrEqual(x + width);
    expect(bottom).toBeLessThanOrEqual(y + height);
  });
});
