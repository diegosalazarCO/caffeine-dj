// The figure behind the player: a woman's leg and foot made of audio cables. It is a body with a
// volume, in centimetres, so that it can bend, tap and turn. The cables run over its skin, and a few of them
// always lie where the camera sees its edge. What moves it is in dance.ts.
import { asShare, partWay, smoothStep } from '../../core/lib/share.ts';
import { crossingAt, FULL_TURN, TURN, type Movement, type Push } from './dance.ts';
import type { Point, Size } from './pad.ts';

/** On the side view of the leg. */
type Flat = readonly [forward: number, up: number];

/** How the joints stand, in degrees. */
interface Pose {
  /** 0 is a straight leg, 90 a leg that sits. */
  readonly knee: number;
  /** 0 is a foot flat on the floor, 70 a dancer's. */
  readonly ankle: number;
  /** How far the toes bend back up. */
  readonly toes: number;
}

const RAD = Math.PI / 180;
const turned = ([x, y]: Flat, degrees: number): Flat => {
  const [sin, cos] = [Math.sin(degrees * RAD), Math.cos(degrees * RAD)];
  return [x * cos - y * sin, x * sin + y * cos];
};
/** Always the same number between 0 and 1 for the same seed. */
function chance(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

type Bone = 'thigh' | 'knee' | 'shin' | 'foot';
/** A cut through the leg: where it crosses the front and the back, and half its width. */
type Slice = readonly [bone: Bone, front: Flat, back: Flat, half: number];

/** From the thigh to where the toes begin. Thigh and shin count from the knee, the foot from the ankle. */
const SLICES: readonly Slice[] = [
  ['thigh', [8.6, 44], [-8.6, 44], 8.1],
  ['thigh', [8.9, 32], [-8.7, 32], 8],
  ['thigh', [8, 20], [-7.7, 20], 7],
  ['thigh', [6.3, 10], [-5.8, 10], 5.5],
  ['knee', [5.4, 1.5], [-4.2, 1], 4.6],
  ['shin', [3.9, -6], [-5.2, -6], 4.3],
  ['shin', [3.4, -14], [-7.5, -13], 5],
  ['shin', [2.7, -23], [-6.1, -23], 4.1],
  ['shin', [2.2, -32], [-3.5, -32], 2.7],
  ['shin', [2, -38.5], [-2.5, -38.5], 2.1],
  ['foot', [2.9, 3.5], [-4.4, 0.9], 2.3],
  ['foot', [4.3, 3.1], [-4.1, -1.5], 2.5],
  ['foot', [5.6, 2.6], [-3.5, -4], 2.7],
  ['foot', [6.9, 2], [-1.9, -5.6], 2.9],
  ['foot', [8.4, 1.2], [1.3, -5.5], 3],
  ['foot', [10.4, 0.1], [5.8, -4.1], 3.4],
  ['foot', [12.9, -1.7], [11.2, -4.9], 4.2],
  ['foot', [15.3, -3.2], [14.7, -5.3], 4.6],
];
const SHIN = 46;
const HIP: Flat = [0, 44];
/** Where the toes begin, on the foot. */
const BALL: Flat = [15.7, -4.1];
/** The ball of the foot when the leg stands still. The leg turns around the line from here to its hip. */
const PIVOT: Flat = [9, -59.5];

type Row = readonly [frontX: number, frontY: number, backX: number, backY: number, half: number];

function posed({ knee, ankle }: Pose): Row[] {
  const place = (bone: Bone, point: Flat): Flat => {
    // The hip lies behind the knee when it bends.
    if (bone === 'thigh') return turned(point, knee);
    if (bone === 'knee') return turned(point, knee / 2);
    if (bone === 'shin') return point;
    const [x, y] = turned(point, -ankle);
    return [x, y - SHIN];
  };
  return SLICES.map(([bone, front, back, half]) => [
    ...place(bone, front),
    ...place(bone, back),
    half,
  ]);
}

/** How far down the leg each slice is, from 0 to 1. Measured once, so that no cable slides while a joint bends. */
const DOWN: readonly number[] = (() => {
  const rows = posed({ knee: 12, ankle: 42, toes: 30 });
  const at = [0];
  for (const [i, b] of rows.slice(1).entries()) {
    const a = rows[i]!;
    const middle = Math.hypot((a[0] + a[2] - b[0] - b[2]) / 2, (a[1] + a[3] - b[1] - b[3]) / 2);
    const edges = Math.hypot(a[0] - b[0], a[1] - b[1]) + Math.hypot(a[2] - b[2], a[3] - b[3]);
    at.push(at[i]! + (middle + edges / 2) / 2);
  }
  return at.map((length) => length / at.at(-1)!);
})();
const [KNEE, ANKLE] = [DOWN[4]!, DOWN[10]!];

/** Where each cable gets its points: closer together towards the foot, where the leg bends the most. */
const STEPS = 30;
const GRID: readonly number[] = Array.from({ length: STEPS + 1 }, (_, i) => {
  const t = i / STEPS;
  return t * (1.35 - 0.35 * t);
});

/** The skin at every place of the grid: a smooth way through all slices (Catmull-Rom). */
function skinOf(rows: readonly Row[]): Row[] {
  const last = rows.length - 1;
  const slope = (i: number, k: number) => {
    const [from, to] = [Math.max(0, i - 1), Math.min(last, i + 1)];
    return (rows[to]![k]! - rows[from]![k]!) / (DOWN[to]! - DOWN[from]!);
  };
  let i = 0;
  return GRID.map((s) => {
    while (i < last - 1 && DOWN[i + 1]! < s) i++;
    const span = DOWN[i + 1]! - DOWN[i]!;
    const t = (s - DOWN[i]!) / span;
    const value = (k: number) => {
      const [a, b] = [rows[i]![k]!, rows[i + 1]![k]!];
      const [da, db] = [slope(i, k) * span, slope(i + 1, k) * span];
      return a + t * (da + t * (3 * (b - a) - 2 * da - db + t * (2 * (a - b) + da + db)));
    };
    return [value(0), value(1), value(2), value(3), value(4)];
  });
}

/**
 * The big toe first: how far it starts ahead of the ball on the floor, to the inner side and above it, how
 * it points outward, the height of its plug, and the share of the leg where its cables leave the foot.
 */
const TOES = [
  { ahead: 0.7, inward: 3.9, above: 0, out: 3, size: 2.05, leaves: 0.95 },
  { ahead: 1.7, inward: 1.25, above: 0.8, out: 0, size: 1.36, leaves: 0.93 },
  { ahead: 1.3, inward: -0.85, above: 1.5, out: -3, size: 1.24, leaves: 0.92 },
  { ahead: 0.4, inward: -2.8, above: 2.1, out: -6, size: 1.13, leaves: 0.905 },
  { ahead: -0.9, inward: -4.6, above: 2.6, out: -10, size: 1.02, leaves: 0.885 },
] as const;
/** Where one toe ends and the next begins, over the width of the foot. */
const BETWEEN = [1, 0.5, 0.1, -0.3, -0.68, -1] as const;

export type Weight = 'thin' | 'middle' | 'thick';

interface Cable {
  readonly weight: Weight;
  /** What it follows: its place on the skin, or the edge of the leg as the camera sees it. */
  readonly on: 'skin' | 'front' | 'back';
  /** For every place of the grid. On the skin 0 is the front and a quarter turn the inner side. */
  readonly angles: readonly number[];
  /** For every place of the grid: 1 runs on the skin, 0 along the bone. */
  readonly depths: readonly number[];
  readonly toe: number;
  /** Where on the end of its plug it goes in, from -1 to 1. */
  readonly across: number;
  readonly above: number;
  /** Where it begins, as a share of the leg. */
  readonly from: number;
  /** Where it lies on the round of the leg, for the waves. */
  readonly round: number;
  /** When it goes over to the next song in a mix, from 0 (first) to 1 (last). */
  readonly order: number;
}

/** The golden ratio spreads things evenly without a pattern. */
const spread = (i: number) => (i * 0.618034) % 1;
/** 1 around the ankle, 0 at the calf and the forefoot. */
const slim = (s: number) =>
  smoothStep(KNEE + 0.14, ANKLE - 0.03, s) * (1 - smoothStep(ANKLE + 0.05, 0.95, s));

const STRANDS = 8;
/** How often a strand winds round the leg between the hip and the heel. */
const WINDS = 0.55;
const wound = (s: number) => WINDS * smoothStep(0, 1, (0.86 - s) / 0.8);

/** Cables lie together in strands, one stronger one and finer ones beside it, that open and close on their way. */
function strandCable(strand: number, member: number, members: number, index: number): Cable {
  const place = (strand + 0.2) / STRANDS;
  const apart = member / members / STRANDS;
  const open = (s: number) => {
    const breath = 0.5 + 0.5 * Math.sin(FULL_TURN * (1.7 * s + 0.37 * strand));
    // On the foot they lie side by side, or their crossings would hide where each toe comes from.
    return partWay(partWay(0.42, 0.92, breath), 0.95, smoothStep(ANKLE - 0.05, ANKLE + 0.1, s));
  };
  const end = place + apart * open(1);
  const [inward, top] = [Math.sin(end * FULL_TURN), Math.cos(end * FULL_TURN)];
  const toe = BETWEEN.slice(1, -1).filter((edge) => inward <= edge).length;
  const [from, to] = [BETWEEN[toe]!, BETWEEN[toe + 1]!];
  const across = (2 * (inward - to)) / (from - to) - 1;
  const weight = member === 0 ? 'middle' : 'thin';
  return {
    weight,
    on: 'skin',
    angles: GRID.map((s) => (place + apart * open(s) - wound(s)) * FULL_TURN),
    depths: GRID.map(
      (s) => 1 - (member ? 0.06 + 0.3 * slim(s) : 0.1 * slim(s)) * chance(index + 9),
    ),
    toe,
    across,
    above: Math.sign(top) * Math.sqrt(Math.max(0, 1 - across * across)),
    // The stronger ones run on the longest, and the others fade out below them.
    from: 0.03 + (member ? 0.05 + 0.13 * spread(index) : 0.05 * chance(index)),
    round: place + apart,
    order: spread(index),
  };
}

/** Two cables share each edge, as in a drawing by hand: one leaves it at the knee, the other takes over. */
function edgeCable(
  on: 'front' | 'back',
  from: number,
  toe: number,
  order: number,
  leaves: (s: number) => number,
): Cable {
  return {
    ...{ weight: 'thick', on, from, toe, order, across: 0, above: 0 },
    angles: GRID.map((s) => leaves(s) * FULL_TURN),
    depths: GRID.map(() => 1),
    round: on === 'front' ? 0 : 0.5,
  };
}

const EDGES: readonly Cable[] = [
  edgeCable('front', 0.02, 2, 0.3, (s) => 0.16 * smoothStep(KNEE - 0.02, KNEE + 0.34, s)),
  edgeCable('front', 0.08, 4, 0.7, (s) => 0.12 * (1 - smoothStep(KNEE - 0.3, KNEE, s))),
  edgeCable('back', 0.03, 1, 0.5, (s) => 0.16 * smoothStep(KNEE - 0.03, KNEE + 0.32, s)),
  edgeCable('back', 0.06, 0, 0.9, (s) => 0.12 * (1 - smoothStep(KNEE - 0.3, KNEE + 0.02, s))),
];

function bundle(members: number): readonly Cable[] {
  const strands = Array.from({ length: STRANDS * members }, (_, i) =>
    strandCable(Math.floor(i / members), i % members, members, i),
  );
  return [...strands, ...EDGES];
}
/** The larger the leg, the more fine cables have room on it. From which scale on, the finest first. */
const BUNDLES = [
  { from: 8, cables: bundle(10) },
  { from: 6, cables: bundle(8) },
  { from: 3.6, cables: bundle(6) },
  { from: 0, cables: bundle(4) },
] as const;

export interface PlugAt extends Point {
  /** In degrees, with the clock. 0 points right. */
  readonly angle: number;
  /** Height of the grip. */
  readonly size: number;
  /** How long it seems: less when it points at us. */
  readonly length: number;
}

export interface Drawing {
  /** One path for each weight. */
  readonly lines: Readonly<Record<Weight, string>>;
  readonly plugs: readonly PlugAt[];
}

/** How the leg stands in a room, and where. Lengths are in centimetres until `scale` makes them pixels. */
export interface Stand extends Point {
  readonly scale: number;
  readonly pose: Pose;
  /** The whole picture, turned with the clock, in degrees. */
  readonly lean: number;
  readonly cables: readonly Cable[];
  /** In pixels, so that the lines are fine in every room. */
  readonly widths: Readonly<Record<Weight, number>>;
}

/** From where the leg is seen, in degrees: `turn` from the side, `tilt` from above. */
const CAMERA = { turn: 26, tilt: 33 };
/** How far the toes come up for a tap, in degrees. */
const TAP = 19;
/** How far a wave may push a cable, in centimetres. The free ends swing the most, and the toes hold still. */
const REACH = GRID.map((s) => {
  const leg = partWay(
    partWay(3.4, 2, smoothStep(0, 0.3, s)),
    1.1,
    smoothStep(KNEE + 0.1, ANKLE, s),
  );
  return leg * (1 - smoothStep(ANKLE, 0.95, s));
});

/** The cables along the edge draw the shape of the leg, so they swing less than the others. */
const EDGE_HOLD = 0.55;

export const STILL: Movement = { turn: 0, lift: 0, live: null, next: null, mixed: 0 };

/** Everything that a drawing covers goes through `cover`. */
export function drawLeg(
  { pose: still, lean, cables }: Pick<Stand, 'pose' | 'lean' | 'cables'>,
  movement: Movement = STILL,
  cover?: (point: Flat) => void,
): Drawing {
  const pose = {
    ...still,
    ankle: still.ankle - TAP * movement.lift,
    toes: still.toes + 0.4 * TAP * movement.lift,
  };
  const way = cameraFor(pose, lean, movement.turn);
  const seen = (forward: number, up: number, inward: number): Flat =>
    way(forward - PIVOT[0], up - PIVOT[1], inward);

  // On the picture a slice is an oval: a middle, the way to its front and the way to its inner side.
  const rows = skinOf(posed(pose));
  const middles = rows.map(([fx, fy, bx, by]) => seen((fx + bx) / 2, (fy + by) / 2, 0));
  const fronts = rows.map(([fx, fy, bx, by]) => way((fx - bx) / 2, (fy - by) / 2, 0));
  const sides = rows.map(([, , , , half]) => way(0, 0, half));
  const reach = rows.map(
    ([fx, fy, bx, by, half], j) => REACH[j]! / ((Math.hypot(fx - bx, fy - by) / 2 + half) / 2),
  );
  const edges = {
    front: edgeOf(middles, fronts, sides, 1),
    back: edgeOf(middles, fronts, sides, -1),
  };

  const toes = toesOf(pose, seen);
  const lines: Record<Weight, string> = { thin: '', middle: '', thick: '' };
  const [live, next] = [movement.live?.prepare(GRID), movement.next?.prepare(GRID)];
  for (const { weight, on, angles, depths, toe, across, above, from, round, order } of cables) {
    const { at, size, leaves } = toes[toe]!;
    const crossed = next ? crossingAt(movement.mixed, order) : 0;
    const [now, then] = [live?.(round), next?.(round)];
    const hold = on === 'skin' ? 1 : EDGE_HOLD;
    const point = (j: number): Flat => {
      const [outA, aroundA] = now ? now(j) : NOWHERE;
      const [outB, aroundB] = crossed && then ? then(j) : NOWHERE;
      const push = reach[j]! * hold;
      let angle = angles[j]!;
      if (on === 'front') angle = edges.front[j]! + angle;
      else if (on === 'back') angle = edges.back[j]! - angle;
      angle += push * partWay(aroundA, aroundB, crossed);
      const depth = depths[j]! + push * partWay(outA, outB, crossed);
      const [toFront, toSide] = [depth * Math.cos(angle), depth * Math.sin(angle)];
      const [middle, front, side] = [middles[j]!, fronts[j]!, sides[j]!];
      return [
        middle[0] + front[0] * toFront + side[0] * toSide,
        middle[1] + front[1] * toFront + side[1] * toSide,
      ];
    };
    const first = GRID.findIndex((s) => s > from);
    const share = (from - GRID[first - 1]!) / (GRID[first]! - GRID[first - 1]!);
    const [a, b] = [point(first - 1), point(first)];
    const path: Flat[] = [[partWay(a[0], b[0], share), partWay(a[1], b[1], share)], b];
    for (let j = first + 1; GRID[j]! <= leaves; j++) path.push(point(j));
    path.push(at(-2.2, across * size * 0.46, above * size * 0.4));
    path.push(at(0.2, across * size * 0.36, above * size * 0.36));
    if (cover) path.forEach(cover);
    lines[weight] += curve(path);
  }
  return { lines, plugs: toes.map((toe) => plugOf(toe, cover)) };
}

const NOWHERE: Push = [0, 0];

/** Turns a way in the leg (forward, up, to its inner side) into one on the picture. The toes point to the left. */
function cameraFor(pose: Pose, lean: number, spin: number) {
  const [hipX, hipY] = turned(HIP, pose.knee);
  const long = Math.hypot(hipX - PIVOT[0], hipY - PIVOT[1]);
  const [axisX, axisY] = [(hipX - PIVOT[0]) / long, (hipY - PIVOT[1]) / long];
  const [sinSpin, cosSpin] = [Math.sin(spin * RAD), Math.cos(spin * RAD)];
  const [sinTurn, cosTurn] = [Math.sin(CAMERA.turn * RAD), Math.cos(CAMERA.turn * RAD)];
  const [sinTilt, cosTilt] = [Math.sin(CAMERA.tilt * RAD), Math.cos(CAMERA.tilt * RAD)];
  const [sinLean, cosLean] = [Math.sin(lean * RAD), Math.cos(lean * RAD)];
  return (forward: number, up: number, inward: number): Flat => {
    const [along, off] = [forward * axisX + up * axisY, forward * axisY - up * axisX];
    const aside = off * cosSpin - inward * sinSpin;
    const side = off * sinSpin + inward * cosSpin;
    const ahead = along * axisX + aside * axisY;
    const x = side * sinTurn - ahead * cosTurn;
    const near = ahead * sinTurn + side * cosTurn;
    const y = near * sinTilt - (along * axisY - aside * axisX) * cosTilt;
    return [x * cosLean - y * sinLean, x * sinLean + y * cosLean];
  };
}

/** For every place of the grid the angle at which the skin turns away from the camera: at the front 1, at the back -1. */
function edgeOf(
  middles: readonly Flat[],
  fronts: readonly Flat[],
  sides: readonly Flat[],
  which: 1 | -1,
): number[] {
  const along = (list: readonly Flat[], j: number): Flat => {
    const [a, b] = [list[Math.max(0, j - 1)]!, list[Math.min(STEPS, j + 1)]!];
    return [b[0] - a[0], b[1] - a[1]];
  };
  let before = which === 1 ? 0 : Math.PI;
  return GRID.map((_, j) => {
    const [middle, front, side] = [along(middles, j), along(fronts, j), along(sides, j)];
    let angle = before;
    // The skin runs a little differently at each angle, so look again from the angle that was found.
    for (let look = 0; look < 3; look++) {
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      let [x, y] = [
        middle[0] + front[0] * cos + side[0] * sin,
        middle[1] + front[1] * cos + side[1] * sin,
      ];
      // In the hollow of the knee the skin can fold back on itself.
      if (x * middle[0] + y * middle[1] <= 0) [x, y] = middle;
      const [toFront, toSide] = [fronts[j]!, sides[j]!];
      const [outX, outY] = [-y * which, x * which];
      angle = Math.atan2(
        outX * toSide[0] + outY * toSide[1],
        outX * toFront[0] + outY * toFront[1],
      );
      angle += FULL_TURN * Math.round((before - angle) / FULL_TURN);
    }
    before = angle;
    return angle;
  });
}

type Seen = (forward: number, up: number, inward: number) => Flat;
interface Toe {
  /** A point so far along the toe, and so far across and above its middle. */
  readonly at: (by: number, across: number, above: number) => Flat;
  readonly size: number;
  readonly leaves: number;
}

function toesOf(pose: Pose, seen: Seen): Toe[] {
  const [ballX, ballY] = turned(BALL, -pose.ankle);
  const [floorX, floorY] = turned([1, 0], pose.toes - pose.ankle);
  return TOES.map(({ ahead, inward, above, out, size, leaves }) => {
    const [forth, aside] = [Math.cos(out * RAD), Math.sin(out * RAD)];
    const x = ballX + floorX * ahead - floorY * above;
    const y = ballY - SHIN + floorY * ahead + floorX * above;
    return {
      at: (by, across, over) =>
        seen(
          x + floorX * forth * by - floorY * over,
          y + floorY * forth * by + floorX * over,
          inward + aside * by + across,
        ),
      size,
      leaves,
    };
  });
}

/** A little more slender than the plugs of the wires. */
const SLENDER = 1.15;
/** Length of a plug with its grip, in heights. */
const PLUG_LENGTH = 3.3;

function plugOf({ at, size }: Toe, cover?: (point: Flat) => void): PlugAt {
  const [[x, y], [toX, toY]] = [at(0, 0, 0), at(1, 0, 0)];
  const angle = Math.atan2(toY - y, toX - x);
  const length = SLENDER * Math.min(1, Math.max(0.5, Math.hypot(toX - x, toY - y)));
  if (cover) {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    cover([x + cos * size * PLUG_LENGTH * length, y + sin * size * PLUG_LENGTH * length]);
    for (const by of [-size / 2, size / 2]) cover([x - sin * by, y + cos * by]);
  }
  return { x, y, angle: angle / RAD, size, length };
}

const short = (value: number) => Math.round(value * 100) / 100;

/** A smooth line that starts and ends in its first and last point and bends towards the others. */
function curve(points: readonly Flat[]): string {
  const last = points.length - 1;
  let path = `M${short(points[0]![0])} ${short(points[0]![1])}`;
  for (let i = 1; i < last; i++) {
    const [a, b] = [points[i]!, points[i + 1]!];
    const [x, y] = i === last - 1 ? b : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    path += `Q${short(a[0])} ${short(a[1])} ${short(x)} ${short(y)}`;
  }
  return path;
}

/** Between the leg and the edges of its room, in pixels. */
const MARGIN = { above: 6, under: 8, beside: 14 };
/** How far a strong wave throws the free ends up, in centimetres. */
const SWING = 2;
/**
 * The words of the pad stand below its handle, from here to there, and begin 14 pixels right of the middle. The
 * leg ends `good` pixels from the middle, and `most` where it needs the room.
 */
const WORDS = { from: 8, to: 90, good: -4, most: 10 };
/** In a very narrow and high room it rather stands behind the words than become smaller than this share. */
const LEAST = 0.85;

/**
 * How it stands in a room whose pad has its handle at the height `handle`: upright on a phone, and leaning
 * back further the wider the room is. It is as large as the room allows, and in the middle of it. It is
 * cropped nowhere, and never squeezed.
 */
export function standIn(room: Size, handle: number): Stand {
  // 0 in a room half as wide as high, 1 in one three times as wide.
  const wide = asShare((room.width / room.height - 0.5) / 2.5);
  const pose = {
    knee: partWay(14, 19, wide),
    // On a narrow page the foot points down, or there would be no room for the toes beside the words.
    ankle: partWay(56, 36, wide),
    toes: partWay(34, 13, wide),
  };
  const lean = partWay(8, 45, wide);
  const points: Flat[] = [];
  for (const turn of [-TURN, 0, TURN])
    for (const lift of [0, 1])
      drawLeg({ pose, lean, cables: BUNDLES.at(-1)!.cables }, { ...STILL, turn, lift }, (point) =>
        points.push(point),
      );
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  const [left, right, top, bottom] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys) - SWING,
    Math.max(...ys),
  ];
  /** Where it stands at this scale: not too far left, not too far right for the words, and how low. */
  const placed = (scale: number) => {
    // It stands on the lower edge, where the buttons begin.
    const y = room.height - MARGIN.under - bottom * scale;
    const besideWords = points.filter(([, at]) => {
      const below = at * scale + y - handle;
      return below > WORDS.from && below < WORDS.to;
    });
    const free = room.width / 2 - Math.max(...besideWords.map(([at]) => at * scale));
    return { y, free, leftmost: MARGIN.beside - left * scale };
  };
  const largest = Math.min(
    (room.width - 2 * MARGIN.beside) / (right - left),
    (room.height - MARGIN.above - MARGIN.under) / (bottom - top),
  );
  let scale = largest;
  let { y, free, leftmost } = placed(scale);
  // On a narrow page the foot needs room on the left of the words.
  while (free + WORDS.most < leftmost && scale > LEAST * largest) {
    scale *= 0.98;
    ({ y, free, leftmost } = placed(scale));
  }
  const middle = room.width / 2 - ((left + right) / 2) * scale;
  const fine = Math.min(1.25, Math.max(0.85, Math.sqrt(scale / 5)));
  return {
    ...{ scale, pose, lean, y },
    x: Math.max(leftmost, Math.min(middle, free + WORDS.good)),
    cables: BUNDLES.find(({ from }) => scale >= from)!.cables,
    widths: { thin: Math.max(0.45, 0.5 * fine), middle: 0.95 * fine, thick: 1.5 * fine },
  };
}
