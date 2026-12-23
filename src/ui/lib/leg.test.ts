import { describe, expect, it } from 'vitest';
import { rippleOf, TURN, waveOf, type Movement } from './dance.ts';
import { drawLeg, standIn, STILL } from './leg.ts';

/** The middle of the player on a phone, a small phone, a phone on its side, a Mac, and a Mac with moods. */
const ROOMS = [
  { width: 390, height: 460 },
  { width: 320, height: 218 },
  { width: 844, height: 164 },
  { width: 1440, height: 432 },
  { width: 1100, height: 170 },
] as const;

/** Every point of the drawing, in pixels of the room. */
function pointsIn(room: (typeof ROOMS)[number], movement: Movement = STILL) {
  const stand = standIn(room);
  const points: { x: number; y: number }[] = [];
  drawLeg(stand, movement, ([x, y]) =>
    points.push({ x: x * stand.scale + stand.x, y: y * stand.scale + stand.y }),
  );
  return points;
}

describe.each(ROOMS)('in a room of $width by $height', (room) => {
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

  it('leaves the room by a few pixels at most with the strongest wave, and only at the top', () => {
    for (let phase = 0; phase < 1; phase += 0.125)
      for (const id of ['toccata', 'saints', 'swan-lake']) {
        const live = rippleOf(waveOf(id), phase, () => 1);
        for (const { x, y } of pointsIn(room, { ...STILL, live })) {
          expect(x).toBeGreaterThan(0);
          expect(x).toBeLessThan(room.width);
          expect(y).toBeGreaterThan(-8);
          expect(y).toBeLessThan(room.height);
        }
      }
  });

  it('is large, and passes behind the handle', () => {
    const ys = pointsIn(room).map(({ y }) => y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.75 * room.height);
    const besideHandle = pointsIn(room).filter(({ y }) => Math.abs(y - room.height / 2) < 20);
    const xs = besideHandle.map(({ x }) => x - room.width / 2);
    expect(Math.min(...xs)).toBeLessThan(0);
    expect(Math.max(...xs)).toBeGreaterThan(-12);
  });

  it('has fine lines that can still be seen', () => {
    const { thin, middle, thick } = standIn(room).widths;
    expect(thin).toBeGreaterThanOrEqual(0.45);
    expect(thin).toBeLessThan(middle);
    expect(middle).toBeLessThan(thick);
    expect(thick).toBeLessThan(2);
  });
});

describe('the leg', () => {
  const stand = standIn(ROOMS[0]);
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
    const bigToe = (turn: number) => drawLeg(stand, { ...STILL, turn }).plugs[0]!.x;
    // In pixels.
    expect((bigToe(0) - bigToe(-TURN)) * stand.scale).toBeGreaterThan(4);
    expect((bigToe(TURN) - bigToe(0)) * stand.scale).toBeGreaterThan(4);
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
