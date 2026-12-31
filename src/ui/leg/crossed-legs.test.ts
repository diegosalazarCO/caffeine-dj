import { describe, expect, it } from 'vitest';
import type { Body } from './body.ts';
import { CROSSED_LEGS } from './crossed-legs.ts';
import { STILL, type Movement } from './dance.ts';
import { Figure } from './figure.ts';
import { CABLES, PARTS, PIECE, SKIN, STYLE, type Scene } from './scene.ts';
import { ANKLE, KNEE, PLACES, RAD, TOES } from './shape.ts';
import {
  SharedDance,
  danceAt,
  extentOf,
  laidIn,
  MAC,
  PHONE,
  placeIn,
  play,
  posed as posedIn,
  pointsOf,
  Strikes,
  strongOf,
  toesOf,
} from './testing.ts';

const [TOP, BELOW] = CROSSED_LEGS.limbs;
const FIVE = TOES.length;
/** The toes of the foot in the air, and of the one below it, the big one first. */
const feetOf = (figure: Figure) => {
  const toes = toesOf(figure.scene);
  return [toes.slice(0, FIVE), toes.slice(FIVE)] as const;
};
const posed = (movement: Partial<Movement>) => posedIn(MAC, movement, CROSSED_LEGS);

describe('the crossed legs', () => {
  /** The loudest music on a Mac. All tests that only look at it share this dance, each for as long as it says. */
  const loud = new SharedDance(new Figure(MAC, CROSSED_LEGS), (figure, look) =>
    play(figure, new Strikes(0.5), 6, look),
  );
  const isWithin = (seconds: number, nowS: number) => Math.round(nowS * 60) <= seconds * 60;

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

  it('keep their pose: the hips and the thighs stay where they are, and a lower leg swings a little', () => {
    const bodies = CROSSED_LEGS.bodiesIn(MAC);
    CROSSED_LEGS.limbs.forEach(({ steps }, leg) => {
      const body = bodies[leg]!;
      const { stand } = body;
      const bend = { turn: 0, lift: 0, give: 0, keys: new Float64Array(FIVE) };
      const seenAt = (movement: Movement) => {
        steps.bend(bend, movement, 0);
        body.bend(bend);
        const { middleX, middleY, frontX, frontY, sideX, sideY } = body;
        const skin = [middleX, middleY, frontX, frontY, sideX, sideY];
        return PLACES.map((_, row) => skin.map((list) => list[row]!));
      };
      const still = seenAt(STILL);
      const dancing = seenAt({ ...danceAt(3.5), nod: 1, slowNod: 1 });
      const ankle = PLACES.findLastIndex((place) => place < ANKLE - 0.06);
      const far = PLACES.map((_, row) =>
        Math.hypot(dancing[row]![0]! - still[row]![0]!, dancing[row]![1]! - still[row]![1]!),
      );
      PLACES.forEach((place, row) => {
        if (place <= KNEE) expect(dancing[row]).toEqual(still[row]);
      });
      expect(far[ankle]! / stand.scale).toBeGreaterThan(0.8);
      expect(far[ankle]! / stand.scale).toBeLessThan(4);
      // The foot goes on from there.
      expect(far.at(-1)!).toBeGreaterThan(1.3 * far[ankle]!);
    });
  });

  /** How far the hips, the shins and the feet are from where they rest in four seconds of a dance, on average and in centimetres. */
  function movedIn(dance: SharedDance, room: typeof PHONE | typeof MAC) {
    const { figure } = dance;
    const { scale } = CROSSED_LEGS.bodiesIn(room)[0]!.stand;
    const spots = laidIn(figure)
      .flat()
      .filter(({ spec }) => !spec.thrown && !spec.hangs)
      .flatMap((cable) =>
        Array.from(cable.rows, (row, i) => ({
          ...{ cable, i, place: PLACES[row]!, sum: 0 },
          rest: placeIn(figure.scene, cable, i),
        })),
      );
    const seen = dance.watch({ looks: 0 }, (notes, nowS) => {
      if (!isWithin(4, nowS)) return;
      notes.looks++;
      for (const spot of spots) {
        const { x, y } = placeIn(figure.scene, spot.cable, spot.i);
        spot.sum += Math.hypot(x - spot.rest.x, y - spot.rest.y);
      }
    });
    return () => {
      const { looks } = seen();
      const between = (from: number, to: number) => {
        const those = spots.filter(({ place }) => place >= from && place < to);
        return those.reduce((sum, spot) => sum + spot.sum, 0) / those.length / looks / scale;
      };
      return [between(0, 0.27), between(0.52, 0.78), between(0.87, 1)] as const;
    };
  }
  const moved = [
    movedIn(
      new SharedDance(new Figure(PHONE, CROSSED_LEGS), (figure, look) =>
        play(figure, new Strikes(0.5), 4, look),
      ),
      PHONE,
    ),
    movedIn(loud, MAC),
  ];

  it('dance with their lower legs and their feet, while the hips hardly move', () => {
    for (const inRoom of moved) {
      const [hips, shins, feet] = inRoom();
      expect(hips).toBeLessThan(0.4);
      expect(shins).toBeGreaterThan(2 * hips);
      expect(feet).toBeGreaterThan(1.3 * shins);
    }
  });

  it('throw no lines off their hips', () => {
    for (const { throws } of CROSSED_LEGS.limbs)
      for (const { lines } of throws)
        for (const { way } of lines) expect(Number.parseFloat(way)).toBeGreaterThan(27);
  });

  it('have hips that stand out only a little beside the crossed knees', () => {
    const figure = new Figure(MAC, CROSSED_LEGS);
    const strong = laidIn(figure)
      .flat()
      .filter(({ spec }) => spec.kind === 'strong');
    const wideIn = (from: number, to: number) => {
      const xs = strong.flatMap((cable) =>
        Array.from(cable.rows).flatMap((row, i) =>
          PLACES[row]! >= from && PLACES[row]! <= to ? [placeIn(figure.scene, cable, i).x] : [],
        ),
      );
      const { from: left, to: right } = extentOf(xs);
      return right - left;
    };
    const share = wideIn(0, 0.3) / wideIn(0.48, 0.58);
    expect(share).toBeGreaterThan(1.2);
    expect(share).toBeLessThan(1.8);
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

  {
    const { figure } = loud;
    const loose = laidIn(figure)
      .flat()
      .filter(({ spec }) => spec.hangs);
    /** How far the end of each is away from the legs, at the least. Towards them is less than nothing. */
    const away = loud.watch(
      loose.map(() => Infinity),
      (notes, nowS) => {
        if (!isWithin(5, nowS)) return;
        loose.forEach((cable, which) => {
          const isLeft = cable.spec.way.endsWith('/0');
          const [pin, end] = [cable.rows.length - 1, cable.count - 1].map((i) =>
            placeIn(figure.scene, cable, i),
          );
          notes[which] = Math.min(notes[which]!, (isLeft ? -1 : 1) * (end!.x - pin!.x));
        });
      },
    );
    it('let their loose cables swing away from the legs, on the left as on the right', () => {
      expect(loose.length).toBeGreaterThan(3);
      loose.forEach((cable, which) =>
        expect(away()[which], cable.spec.way).toBeGreaterThan(-0.04 * cable.long),
      );
    });
  }

  it('have no plug that snaps to another place from one picture to the next', () => {
    const BPM = 128;
    for (const ears of [new Strikes(60 / BPM), null]) {
      const figure = new Figure(MAC, CROSSED_LEGS);
      const plugs = laidIn(figure)
        .flat()
        .filter(({ spec }) => ['jack', 'pins', 'usb'].includes(spec.top ?? ''));
      expect(plugs.length).toBeGreaterThan(3);
      // From the first picture on, as the music here begins all at once.
      let before: { x: number; y: number }[] = [];
      let furthest = 0;
      const look = () => {
        const now = plugs.map((cable) => placeIn(figure.scene, cable, 0));
        now.forEach(({ x, y }, i) => {
          const last = before[i] ?? { x, y };
          furthest = Math.max(furthest, Math.hypot(x - last.x, y - last.y));
        });
        before = now;
      };
      play(figure, ears, 6, look, { movementAt: (nowS) => danceAt((nowS * BPM) / 60) });
      expect(furthest).toBeLessThan(6.5);
    }
  });

  {
    const walked = loud.watch([[], []] as { x: number; y: number }[][], (paths) =>
      feetOf(loud.figure).forEach(([big], foot) => paths[foot]!.push({ x: big!.x, y: big!.y })),
    );
    it('move their feet without a jerk while a drum strikes on every beat', () => {
      for (const path of walked()) {
        const steps = path
          .slice(1)
          .map(({ x, y }, i) => ({ x: x - path[i]!.x, y: y - path[i]!.y }));
        const changes = steps
          .slice(1)
          .map(({ x, y }, i) => Math.hypot(x - steps[i]!.x, y - steps[i]!.y));
        expect(extentOf(steps.map(({ x, y }) => Math.hypot(x, y))).to).toBeLessThan(6);
        expect(extentOf(changes).to).toBeLessThan(2);
        const heights = extentOf(path.map(({ y }) => y));
        expect(heights.to - heights.from).toBeGreaterThan(8);
      }
    });
  }

  /** The sharpest turn of any strong line, in degrees. Points so close together that an eye sees one do not count. */
  function sharpestIn(scene: Scene, strong: readonly number[]): number {
    const APART = 3;
    let sharpest = 0;
    for (const style of strong) {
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
    return sharpest;
  }

  {
    const { scene } = loud.figure;
    const strong = strongOf(scene);
    const atRest = sharpestIn(scene, strong);
    const kinks = loud.watch({ sharpest: 0 }, (notes, nowS) => {
      if (isWithin(3, nowS)) notes.sharpest = Math.max(notes.sharpest, sharpestIn(scene, strong));
    });
    it('have no strong line with a kink where the skin folds, and none that folds back on itself, however loud it is', () => {
      expect(atRest).toBeLessThan(36);
      expect(kinks().sharpest).toBeLessThan(75);
    });
  }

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
    for (const body of CROSSED_LEGS.bodiesIn(MAC)) {
      const { pose } = (body as Body).stand;
      expect(pose.knee).toBeGreaterThan(85);
      expect(pose.knee).toBeLessThan(125);
      expect(Math.cos(pose.ankle * RAD)).toBeGreaterThan(0.5);
    }
  });
});
