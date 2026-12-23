import { describe, expect, it } from 'vitest';
import { rippleOf, TURN, waveOf, type Movement } from './dance.ts';
import { drawLeg, standIn, STILL } from './leg.ts';
import type { Size } from './pad.ts';

/** The page above the buttons, and how high the handle of the pad is in it. */
const ROOMS = [
  { on: 'a phone', width: 390, height: 724, handle: 494 },
  { on: 'a phone with the bars of Safari', width: 390, height: 544, handle: 404 },
  { on: 'a small phone', width: 320, height: 448, handle: 339 },
  { on: 'a long phone', width: 360, height: 760, handle: 512 },
  { on: 'a long and large phone', width: 412, height: 840, handle: 552 },
  { on: 'a phone on its side', width: 844, height: 318, handle: 236 },
  { on: 'the smallest phone on its side', width: 568, height: 200, handle: 177 },
  { on: 'a tablet', width: 820, height: 1048, handle: 716 },
  { on: 'a small Mac', width: 1100, height: 676, handle: 578 },
  { on: 'a Mac', width: 1440, height: 816, handle: 648 },
  { on: 'a large screen', width: 2560, height: 1216, handle: 848 },
  { on: 'a very wide screen', width: 3440, height: 1216, handle: 848 },
] as const;

/** Every point of the drawing, in pixels of the room. */
function pointsIn(room: Size & { handle: number }, movement: Movement = STILL) {
  const stand = standIn(room, room.handle);
  const points: { x: number; y: number }[] = [];
  drawLeg(stand, movement, ([x, y]) =>
    points.push({ x: x * stand.scale + stand.x, y: y * stand.scale + stand.y }),
  );
  return points;
}
const extent = (values: number[]) => ({ from: Math.min(...values), to: Math.max(...values) });

describe.each(ROOMS)('on $on', (room) => {
  it('fits, also while it turns and taps', () => {
    for (const turn of [-TURN, 0, TURN])
      for (const lift of [0, 1])
        for (const { x, y } of pointsIn(room, { ...STILL, turn, lift })) {
          expect(x).toBeGreaterThan(0);
          expect(x).toBeLessThan(room.width);
          expect(y).toBeGreaterThan(0);
          expect(y).toBeLessThan(room.height);
        }
  });

  it('leaves the page by a little at most with the strongest wave, and only at the top', () => {
    for (let phase = 0; phase < 1; phase += 0.125)
      for (const id of ['toccata', 'saints', 'swan-lake']) {
        const live = rippleOf(waveOf(id), phase, () => 1);
        for (const { x, y } of pointsIn(room, { ...STILL, live })) {
          expect(x).toBeGreaterThan(0);
          expect(x).toBeLessThan(room.width);
          expect(y).toBeGreaterThan(-0.02 * room.height);
          expect(y).toBeLessThan(room.height);
        }
      }
  });

  it('is as high as the page, and stands in the middle of it', () => {
    const [across, up] = [
      extent(pointsIn(room).map(({ x }) => x)),
      extent(pointsIn(room).map(({ y }) => y)),
    ];
    expect(up.to - up.from).toBeGreaterThan(0.87 * room.height);
    expect(Math.abs((across.from + across.to) / 2 - room.width / 2)).toBeLessThan(
      0.08 * room.width,
    );
  });

  it('leaves the corner below the handle free for words', () => {
    for (const turn of [-TURN, 0, TURN])
      for (const { x, y } of pointsIn(room, { ...STILL, turn }))
        if (y > room.handle + 10 && y < room.handle + 88)
          expect(x).toBeLessThanOrEqual(room.width / 2 + 10);
  });

  it('has fine lines that can still be seen', () => {
    const { thin, middle, thick } = standIn(room, room.handle).widths;
    expect(thin).toBeGreaterThanOrEqual(0.45);
    expect(thin).toBeLessThan(middle);
    expect(middle).toBeLessThan(thick);
    expect(thick).toBeLessThan(2);
  });
});

it('stays large in a window beside another one, where it has no room beside the words', () => {
  for (const room of [
    { width: 320, height: 904, handle: 584 },
    { width: 320, height: 1060, handle: 662 },
    { width: 375, height: 1074, handle: 669 },
  ]) {
    const up = extent(pointsIn(room).map(({ y }) => y));
    expect(up.to - up.from).toBeGreaterThan(1.5 * room.width);
    for (const turn of [-TURN, 0, TURN]) {
      const across = extent(pointsIn(room, { ...STILL, turn, lift: 1 }).map(({ x }) => x));
      expect(across.from).toBeGreaterThan(0);
      expect(across.to).toBeLessThan(room.width);
    }
  }
});

it('has more cables the larger it is', () => {
  const cables = (width: number, height: number, handle: number) =>
    standIn({ width, height }, handle).cables.length;
  expect(cables(568, 200, 177)).toBe(36);
  expect(cables(320, 448, 339)).toBe(52);
  expect(cables(390, 724, 494)).toBe(68);
  expect(cables(1440, 816, 648)).toBe(84);
});

it('leans back further the wider the page is', () => {
  const lean = (width: number) => standIn({ width, height: 700 }, 500).lean;
  expect(lean(350)).toBeLessThan(lean(700));
  expect(lean(700)).toBeLessThan(lean(1400));
  expect(lean(1400)).toBeLessThan(lean(2100));
  // But never flat.
  expect(lean(7000)).toBe(lean(2100));
});

describe('the leg', () => {
  const stand = standIn(ROOMS[0], ROOMS[0].handle);
  const commands = (movement: Movement) =>
    Object.values(drawLeg(stand, movement).lines).map((path) => path.replace(/[-\d. ]+/g, ''));

  it('has five plugs for toes, the big one first', () => {
    const sizes = drawLeg(stand).plugs.map(({ size }) => size);
    expect(sizes).toHaveLength(5);
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
  });

  it('keeps every cable whole however it moves, so that none appears or goes', () => {
    const live = rippleOf(waveOf('toccata'), 0.3, () => 1);
    for (const turn of [-TURN, 7, TURN])
      expect(commands({ ...STILL, turn, lift: 0.6, live })).toEqual(commands(STILL));
  });

  it('can be seen to turn, to one side and to the other', () => {
    /** How far the big toe is to the right of the little one, in pixels. */
    const fan = (turn: number) => {
      const { plugs } = drawLeg(stand, { ...STILL, turn });
      return (plugs[0]!.x - plugs[4]!.x) * stand.scale;
    };
    expect(fan(0) - fan(-TURN)).toBeGreaterThan(12);
    expect(fan(TURN) - fan(0)).toBeGreaterThan(12);
  });

  it('lifts the toes for a tap, and holds them still in a wave', () => {
    const at = (movement: Partial<Movement>) => drawLeg(stand, { ...STILL, ...movement }).plugs;
    for (const [toe, { y }] of at({ lift: 1 }).entries()) expect(y).toBeLessThan(at({})[toe]!.y);
    expect(at({ live: rippleOf(waveOf('toccata'), 0.3, () => 1) })).toEqual(at({}));
  });

  it('follows one song at the start of a mix, and the other at its end', () => {
    const [one, other] = [
      rippleOf(waveOf('toccata'), 0.3, () => 1),
      rippleOf(waveOf('saints'), 0.8, () => 1),
    ];
    const during = (mixed: number) =>
      drawLeg(stand, { ...STILL, live: one, next: other, mixed }).lines;
    expect(during(0)).toEqual(drawLeg(stand, { ...STILL, live: one }).lines);
    expect(during(1)).toEqual(drawLeg(stand, { ...STILL, live: other }).lines);
    // One cable after the other goes over, and not all of them a little.
    const cables = (mixed: number) =>
      Object.values(during(mixed)).flatMap((path) => path.split('M').slice(1));
    const [first, last] = [cables(0), cables(1)];
    const gone = (mixed: number) => {
      const now = cables(mixed);
      return {
        stay: now.filter((cable, i) => cable === first[i]).length,
        over: now.filter((cable, i) => cable === last[i]).length,
      };
    };
    const [early, half, late] = [gone(0.25), gone(0.5), gone(0.75)];
    expect(half.stay).toBeGreaterThan(first.length / 4);
    expect(half.over).toBeGreaterThan(first.length / 4);
    expect(early.over).toBeLessThan(half.over);
    expect(half.over).toBeLessThan(late.over);
  });

  it('has its strong cables where the camera sees the edge, from every side', () => {
    const pointsOf = (path: string) =>
      [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)(?=[QM]|$| )/g)].map(
        ([, x, y]) => [+x!, +y!] as const,
      );
    for (const turn of [-TURN, 0, TURN]) {
      const { thin, middle, thick } = drawLeg(stand, { ...STILL, turn }).lines;
      const [strong, all] = [pointsOf(thick), pointsOf(thin + middle + thick)];
      const top = Math.min(...all.map(([, y]) => y));
      // Thigh, knee and calf. Below them the cables part for the toes.
      for (let from = top + 20; from < top + 60; from += 5) {
        const xs = (points: typeof all) =>
          points.filter(([, y]) => y >= from && y < from + 5).map(([x]) => x);
        expect(Math.abs(Math.min(...xs(strong)) - Math.min(...xs(all)))).toBeLessThan(1);
        expect(Math.abs(Math.max(...xs(strong)) - Math.max(...xs(all)))).toBeLessThan(1);
      }
    }
  });
});
