import { describe, expect, it } from 'vitest';
import { Body } from './body.ts';
import { CROSSED_LEGS } from './crossed-legs.ts';
import { STILL, type Movement } from './dance.ts';
import { Figure } from './figure.ts';
import { CABLES, PARTS, PIECE, SKIN, STYLE } from './scene.ts';
import { ANKLE, PLACES, RAD, TOES } from './shape.ts';
import {
  danceAt,
  extentOf,
  laidIn,
  MAC,
  PHONE,
  placeIn,
  play,
  pointsOf,
  SILENCE,
  Strikes,
  strongOf,
  toesOf,
} from './testing.ts';

const [TOP, BELOW] = CROSSED_LEGS.legs;
const FIVE = TOES.length;
/** The toes of the foot in the air, and of the one below it, the big one first. */
const feetOf = (figure: Figure) => {
  const toes = toesOf(figure.scene);
  return [toes.slice(0, FIVE), toes.slice(FIVE)] as const;
};
function posed(movement: Partial<Movement>): Figure {
  const figure = new Figure(MAC, CROSSED_LEGS);
  figure.move({ ...STILL, energy: 1, ...movement }, SILENCE, 0);
  return figure;
}

describe('the crossed legs', () => {
  it('have five toes on each foot, the big one on the inner side', () => {
    for (const room of [PHONE, MAC]) {
      const feet = feetOf(new Figure(room, CROSSED_LEGS));
      for (const foot of feet) {
        expect(foot).toHaveLength(5);
        const halves = foot.map(({ half }) => half);
        expect(halves).toEqual([...halves].sort((a, b) => b - a));
      }
      // The right foot of somebody who looks at us is on top, and its inner side is on the right for us.
      const [top, below] = feet.map((foot) => foot.map(({ x }) => x));
      expect(top).toEqual([...top!].sort((a, b) => b - a));
      expect(below).toEqual([...below!].sort((a, b) => a - b));
    }
  });

  it.each([TOP!, BELOW!])('have a strong cable of its own for each toe', ({ cables, outline }) => {
    for (const toe of TOES.keys()) {
      const own = cables.filter((spec) => spec.kind === 'strong' && spec.toe === toe);
      expect(own.filter((spec) => !outline.includes(spec))).toHaveLength(1);
    }
  });

  it('keep their pose, and move only their feet', () => {
    const rows = Array.from(PLACES.keys()).filter((row) => PLACES[row]! < ANKLE - 0.13);
    const stands = CROSSED_LEGS.standIn(MAC);
    CROSSED_LEGS.legs.forEach(({ shape, steps }, leg) => {
      const body = new Body(stands[leg]!, shape);
      const bend = { turn: 0, lift: 0, give: 0, keys: new Float64Array(FIVE) };
      const seenAt = (movement: Movement, pushed: number) => {
        steps.bend(bend, movement, pushed);
        body.bend(bend);
        const { middleX, middleY, frontX, frontY, sideX, sideY } = body;
        const skin = [middleX, middleY, frontX, frontY, sideX, sideY];
        return {
          legs: skin.flatMap((list) => rows.map((row) => list[row]!)),
          toe: body.toes[0]!.y,
        };
      };
      const still = seenAt(STILL, 0);
      const dancing = seenAt({ ...danceAt(3.5), slowNod: 1 }, 0);
      dancing.legs.forEach((at, i) => expect(at).toBeCloseTo(still.legs[i]!, 6));
      expect(dancing.toe).toBeLessThan(still.toe - 5);
    });
  });

  it('put their feet down with the beat', () => {
    const [up, down] = [posed({ nod: 1, slowNod: 1 }), posed({})].map((figure) =>
      feetOf(figure).map(([big]) => big!.y),
    );
    for (const foot of [0, 1]) expect(up![foot]).toBeLessThan(down![foot]! - 4);
  });

  /** How far each toe of both feet goes from its place at rest while only one voice strikes, and nothing else moves. */
  function pushedBy(voice: number) {
    const figure = new Figure(MAC, CROSSED_LEGS);
    const strike = new Strikes(1);
    const ears = Object.assign(new Strikes(1), {
      level: (which: number, agoS: number) => {
        strike.nowS = ears.nowS;
        return which === voice ? strike.level(which, agoS) : 0;
      },
    });
    const rest = feetOf(figure);
    const far = rest.map((foot) => foot.map(() => ({ far: 0, down: 0 })));
    const look = () =>
      feetOf(figure).forEach((foot, leg) =>
        foot.forEach(({ x, y }, toe) => {
          const from = rest[leg]![toe]!;
          const most = far[leg]![toe]!;
          most.far = Math.max(most.far, Math.hypot(x - from.x, y - from.y));
          most.down = Math.max(most.down, y - from.y);
        }),
      );
    play(figure, ears, 0.9, look, { movementAt: () => ({ ...STILL, energy: 1 }) });
    return far;
  }

  it('put their feet further down for a drum, and for the bass', () => {
    for (const [voice, least] of [
      [0, 1.5],
      [1, 0.8],
    ] as const)
      for (const [big] of pushedBy(voice)) {
        expect(big!.far).toBeGreaterThan(least);
        expect(big!.down).toBeGreaterThan(0.2);
      }
  });

  it('play their toes like keys, each with a voice of its own', () => {
    // The voice of the second toe.
    for (const foot of pushedBy(3)) {
      expect(foot[1]!.far).toBeGreaterThan(0.8);
      for (const toe of [0, 2, 3, 4]) expect(foot[toe]!.far).toBeLessThan(0.1);
    }
  });

  it('let their loose cables swing away from the legs, on the left as on the right', () => {
    const figure = new Figure(MAC, CROSSED_LEGS);
    const loose = laidIn(figure)
      .flat()
      .filter(({ spec }) => spec.hangs);
    expect(loose.length).toBeGreaterThan(3);
    play(figure, new Strikes(0.5), 5, () => {
      for (const cable of loose) {
        const isLeft = cable.spec.way.endsWith('/0');
        const [pin, end] = [cable.rows.length - 1, cable.count - 1].map((i) =>
          placeIn(figure.scene, cable, i),
        );
        const away = (isLeft ? -1 : 1) * (end!.x - pin!.x);
        expect(away, cable.spec.way).toBeGreaterThan(-0.04 * cable.long);
      }
    });
  });

  it('move their feet without a jerk while a drum strikes on every beat', () => {
    const figure = new Figure(MAC, CROSSED_LEGS);
    const paths: { x: number; y: number }[][] = [[], []];
    play(figure, new Strikes(0.5), 6, () =>
      feetOf(figure).forEach(([big], foot) => paths[foot]!.push({ x: big!.x, y: big!.y })),
    );
    for (const path of paths) {
      const steps = path.slice(1).map(({ x, y }, i) => ({ x: x - path[i]!.x, y: y - path[i]!.y }));
      const changes = steps
        .slice(1)
        .map(({ x, y }, i) => Math.hypot(x - steps[i]!.x, y - steps[i]!.y));
      expect(extentOf(steps.map(({ x, y }) => Math.hypot(x, y))).to).toBeLessThan(6);
      expect(extentOf(changes).to).toBeLessThan(2);
      const heights = extentOf(path.map(({ y }) => y));
      expect(heights.to - heights.from).toBeGreaterThan(8);
    }
  });

  it('have no strong line that folds back on itself where the skin does, however loud it is', () => {
    const figure = new Figure(MAC, CROSSED_LEGS);
    const { scene } = figure;
    const strong = strongOf(scene);
    const APART = 3;
    let sharpest = 0;
    play(figure, new Strikes(0.5), 3, () => {
      for (const style of strong) {
        // Points so close together that an eye sees one would seem to turn at random.
        const line: { x: number; y: number }[] = [];
        for (const point of pointsOf(scene, style)) {
          const last = line.at(-1);
          if (!last || Math.hypot(point.x - last.x, point.y - last.y) > APART) line.push(point);
        }
        for (let i = 2; i < line.length; i++) {
          const [a, b, c] = [line[i - 2]!, line[i - 1]!, line[i]!];
          const [x, y] = [b.x - a.x, b.y - a.y];
          const [nextX, nextY] = [c.x - b.x, c.y - b.y];
          const turn = Math.atan2(x * nextY - y * nextX, x * nextX + y * nextY);
          sharpest = Math.max(sharpest, Math.abs(turn) / RAD);
        }
      }
    });
    expect(sharpest).toBeLessThan(75);
  });

  it('hide each other where one lies in front of the other', () => {
    const { styles, pieces } = new Figure(MAC, CROSSED_LEGS).scene;
    const kinds = Array.from(
      { length: pieces.length / PIECE },
      (_, i) => styles[pieces[i * PIECE + 1]! * STYLE]!,
    );
    const skins = kinds.flatMap((kind, i) => (kind === SKIN && kinds[i - 1] !== SKIN ? [i] : []));
    // The hip and the thigh of the one on top, the whole leg below, and the knee and the shin on top.
    expect(skins).toHaveLength(2);
    for (const from of [0, ...skins]) {
      const layer = kinds.slice(
        from + 1,
        skins.find((at) => at > from),
      );
      expect(layer.filter((kind) => kind === CABLES.strong).length).toBeGreaterThan(20);
    }
    const lastSkin = kinds.lastIndexOf(SKIN);
    const toes = kinds.flatMap((kind, i) => (kind === PARTS.grip ? [i] : []));
    expect(toes.filter((at) => at < lastSkin)).toHaveLength(5);
    expect(toes.filter((at) => at > lastSkin)).toHaveLength(5);
  });

  it('sit as people do: the knees are bent, and the feet are not', () => {
    for (const { pose } of CROSSED_LEGS.standIn(MAC)) {
      expect(pose.knee).toBeGreaterThan(85);
      expect(pose.knee).toBeLessThan(125);
      expect(Math.cos(pose.ankle * RAD)).toBeGreaterThan(0.5);
    }
  });
});
