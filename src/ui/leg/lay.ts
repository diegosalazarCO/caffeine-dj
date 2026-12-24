// Lays the cables of the composition on the skin of a leg that stands still, and works out all that never changes:
// where the points of each cable are, how wide it is there, and how it swings.
import { asShare, partWay, smoothStep } from '../../core/lib/share.ts';
import { acrossAt, keysOf, type Kind, type Spec } from './cables.ts';
import { FULL_TURN } from './dance.ts';
import { POINT } from './scene.ts';
import { PLACES, ROWS, rowAt } from './shape.ts';
import { skinAt, type Skin } from './skin.ts';

/** Pixels for a centimetre on a leg where the widths of the composition are meant. */
const MEANT = 8.87;
/** Lines become finer on a smaller leg, but not by as much as the leg becomes smaller. */
const FINER = 0.85;
/** No cable of a kind is finer than this, in pixels, or its pattern would close or the line go. */
const FINEST: Record<Kind, number> = {
  ...{ strong: 1.4, middle: 0.9, hair: 0.5, rope: 4.4, braid: 5.4, thrown: 0.55 },
};
/** How much of the slimness of a limb each kind takes on. The pattern of a rope needs room. */
const SLIMS: Record<Kind, number> = {
  ...{ strong: 1, middle: 1, hair: 0, rope: 0.45, braid: 0.45, thrown: 0 },
};
/** A cable leaves the foot this much before its toe says, and goes into it in one long bend of so many points. */
const EARLY = 0.045;
export const BEND = 6;
/** A wire that ends on the skin becomes fine over this distance, in pixels. */
const FADES = 60;
/** A line of a pen begins with this part of its width, and is whole after so many centimetres. */
const [POINTED, TAPERS] = [0.12, 7];
/** A cable that goes across a limb has so many points. */
const CROSSING = 9;
/** A coil grows out of the straight cable in so many turns, and back into it. A loop is so much flatter along its cable. */
const [GROWS, FLAT] = [3, 1];
/** The loops of a cable that lies on a limb are few, so they grow at once. */
const GROWS_SOON = 0.7;
/** So near to a plug a cable does not swing, in pixels, and a free end swings by only this part. */
const [TIED, FREE] = [40, 0.4];
/** Angles nearer to the edge than this are under the outline, and a rope never goes further from it than this. */
const [NEAREST, FURTHEST] = [0.1, 1.25];
/** Half of a rope and half of the outline, both as wide as a strong sound makes them, and the page between them. */
const BESIDE_EDGE = { rope: 1.35, outline: 7.5, page: 2 };
/** The cymbals lift the wires of a group side by side, the innermost by this share of the outermost. */
const LEAST_LIFT = 0.55;
/** How long the waves of a string are, in centimetres. */
const WAVE = { middle: 30, hair: 21 };

export interface Cable {
  readonly spec: Spec;
  /** Its number, also of its style. */
  readonly id: number;
  /** Its first point in the scene that is not only there to bend the line, and how many there are. */
  readonly first: number;
  readonly count: number;
  /** Half its width at rest, in pixels, and at each point, where the ankle may make it slim. */
  readonly half: number;
  readonly halves: Float32Array;
  /** What part of its width each point ever has: 1, if its beginning is not pointed. */
  readonly tapers: Float32Array;
  /** How far along the resting cable each point is, and how long it is, in pixels. */
  readonly along: Float32Array;
  readonly long: number;
  /** How high the plug is that runs down it in a mix, in pixels, or 0 if it goes over without one. */
  readonly plug: number;
  /** The row of the skin for each point that lies on it. */
  readonly rows: Uint8Array;
  /** For one that goes across the limb: how far each point is on the way to the next row. */
  readonly between: Float32Array | null;
  /** For one with loops: how far each point is along its way and beside it, in pixels, one after the other. */
  readonly loops: Float32Array | null;
  /** How far the first is on the way to the second, and the last but one on the way to the last. */
  readonly begins: number;
  readonly ends: number;
  /** Its angle on the skin, and how far it lies out of it, as a share of the radius. */
  readonly angles: Float32Array;
  readonly outs: Float32Array;
  /** Its place between the two edges that the eye sees, and how much it keeps to that when the leg turns. */
  readonly across: Float32Array;
  readonly holds: Float32Array;
  /** How near it may come to an edge, in radians. */
  readonly nearest: Float32Array;
  /** How much it cuts a corner, as it is stiff, from 0 to 1: a fine wire only while it is lifted. */
  readonly cuts: Float32Array;
  /** How far each point swings as part of a string, from -1 to 1. */
  readonly string: Float32Array;
  /** How far each point leaves the skin when the cable is lifted, from 0 at both ends to 1. */
  readonly bow: Float32Array;
  /** How far the cymbals lift it, against the other wires of its group: from the least to 1 for the outermost. */
  readonly lifts: number;
  /** Where it lies on the round of the leg, in turns, for the waves. */
  readonly round: number;
  /** A number between 0 and 1 of its own, or of its group. */
  readonly chance: number;
}

/**
 * The plug that runs down a cable in a mix: how high against the width of that cable, and in pixels on a Mac. It is
 * far larger than those that always sit on the leg.
 */
const PLUG = { wide: 3.2, least: 18.5, most: 21 };

/** Always the same number between 0 and 1 for the same seed. */
export function chance(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** How fine lines are on a leg of this size: 1 as in the composition. */
export const finenessOf = (scale: number) => (scale / MEANT) ** FINER;

/**
 * Lays all cables on a body that stands still, from back to front. `tailOf` has the distances between the points
 * that hang from the end of a cable. A second leg has its numbers and its points `after` those of the first one.
 */
export function layCables(
  body: Skin,
  specs: readonly Spec[],
  tailOf: (spec: Spec) => readonly number[],
  after = { cables: 0, points: 0 },
): Cable[] {
  const cables: Cable[] = [];
  let first = after.points + 1;
  for (const spec of [...specs].sort((a, b) => a.layer - b.layer)) {
    const cable = layCable(body, spec, tailOf(spec), after.cables + cables.length, first);
    cables.push(cable);
    // One more point beyond each end, so that the line begins and ends in its first and last point.
    first += cable.count + 2;
  }
  return cables;
}

function layCable(
  body: Skin,
  spec: Spec,
  tail: readonly number[],
  id: number,
  first: number,
): Cable {
  const { kind, toe } = spec;
  const { scale } = body.stand;
  const { tips, slim, opensTop, cuts, size } = body.shape;
  const keys = keysOf(spec.way);
  const { rows, places, across, between, begins, ends } = spec.crosses
    ? goAcross(keys)
    : goDown(
        keys,
        toe === undefined ? keys.at(-1)![0] / 100 : tips[toe]!.leaves - EARLY,
        stepOf(spec, body),
      );
  const last = rows.length - 1;
  const angles = rows.map((row, i) => {
    const [front, back] = [body.frontEdge[row]!, body.backEdge[row]!];
    return front + across[i]! * (back - front);
  });
  // The wires of a group open and swing together.
  const own = chance((spec.group ?? id) + 40);
  const outs = places.map((s) => opensTop * (1 - smoothStep(0, 0.2, s)) ** 2 * (0.6 + 0.8 * own));
  const keeps = kind === 'strong' || kind === 'thrown' || spec.hidden || spec.hangs !== undefined;
  const holds = across.map((share) =>
    keeps || kind === 'middle' ? 1 - smoothStep(0.03, 0.24, Math.min(share, 1 - share)) : 0,
  );

  const mix = (a: readonly number[], b: readonly number[], by: number) =>
    [partWay(a[0]!, b[0]!, by), partWay(a[1]!, b[1]!, by)] as const;
  const xs = rows.map((row, i) => {
    const at = (row: number) => skinAt(body, row, angles[i]!, 1 + outs[i]!);
    return between ? mix(at(row), at(row + 1), between[i]!) : at(row);
  });
  [xs[0], xs[last]] = [mix(xs[0]!, xs[1]!, begins), mix(xs[last - 1]!, xs[last]!, ends)];
  const loops = spec.loops ? loopsOf(spec.loops, places, scale) : null;
  if (loops) {
    const points = Float32Array.from(xs.flatMap(([x, y]) => [x, y, 0, 0]));
    curl(points, 0, loops, () => 1);
    xs.forEach((_, i) => (xs[i] = [points[i * POINT]!, points[i * POINT + 1]!]));
  }
  const gaps = xs.slice(1).map(([x, y], i) => Math.hypot(x - xs[i]![0], y - xs[i]![1]));
  if (toe !== undefined) {
    const { x, y } = body.toes[toe]!;
    const bend = Math.hypot(x - xs[last]![0], y - xs[last]![1]) / BEND;
    for (let i = 0; i < BEND; i++) gaps.push(bend);
  }
  const along = [0];
  for (const gap of [...gaps, ...tail]) along.push(along.at(-1)! + gap);
  const long = along.at(-1)!;

  const fineness = finenessOf(scale);
  const half = Math.max(FINEST[kind], spec.width * fineness) / 2;
  const halves = along.map((at, i) => {
    const wide = half * (1 - SLIMS[kind] * slim(places[Math.min(i, last)]!));
    if (kind !== 'hair') return wide;
    const fades = FADES * size;
    const fadesIn = spec.startsUnder ? 1 : smoothStep(-0.25 * fades, fades, at);
    const fadesOut = toe === undefined ? smoothStep(-0.25 * fades, fades, long - at) : 1;
    return wide * fadesIn * fadesOut;
  });
  // A rope lies beside the outline, and a wire goes under it. What crosses the limb may go up to it.
  const nearest = rows.map((row, i) => {
    if (spec.crosses) return 0;
    if (keeps) return holds[i]! > 0 ? 0 : NEAREST;
    if (kind !== 'rope' && kind !== 'braid') return NEAREST;
    const { rope, outline, page } = BESIDE_EDGE;
    const wide = rope * halves[i]! + (outline + page) * fineness * size;
    const room = (wide * body.centimetre[row]!) / scale;
    return Math.min(FURTHEST, Math.acos(1 - Math.min(0.75, room)));
  });
  const tied = TIED * size;
  const free = along.map((at) => {
    const start =
      spec.top || spec.startsUnder
        ? smoothStep(0, tied, at)
        : FREE + (1 - FREE) * smoothStep(0, 2 * tied, at);
    const held = toe !== undefined || spec.end || spec.endsUnder || spec.hangs !== undefined;
    return start * (held ? smoothStep(0, 2 * tied, long - at) : 1);
  });
  const wave = (kind === 'hair' ? WAVE.hair : WAVE.middle) * scale * size;
  const phase = chance(spec.group ?? id + 3);
  const string = along.map((at, i) => free[i]! * Math.sin(FULL_TURN * (at / wave + phase)));

  return {
    ...{ spec, id, first, count: along.length, half, long, begins, ends, chance: own },
    plug:
      spec.turn === undefined
        ? 0
        : size * fineness * Math.min(PLUG.most, Math.max(PLUG.least, PLUG.wide * spec.width)),
    // The outline moves as if it were right in front or right behind, whichever way the eye sees the leg.
    round: across.every((share) => share === across[0])
      ? across[0]! / 2
      : angles[Math.floor(rows.length / 3)]! / FULL_TURN,
    rows: Uint8Array.from(rows),
    between: between && Float32Array.from(between),
    loops,
    halves: Float32Array.from(halves),
    tapers: Float32Array.from(along, (at) =>
      spec.tapers ? partWay(POINTED, 1, smoothStep(0, TAPERS * scale * size, at)) : 1,
    ),
    lifts: partWay(LEAST_LIFT, 1, spec.nth ?? 1),
    along: Float32Array.from(along),
    angles: Float32Array.from(angles),
    outs: Float32Array.from(outs),
    across: Float32Array.from(across),
    holds: Float32Array.from(holds),
    nearest: Float32Array.from(nearest),
    cuts: Float32Array.from(across, (share, i) =>
      kind === 'hair' ? 0.6 : cuts(places[i]!, share),
    ),
    string: Float32Array.from(string),
    // Its two ends lie flat on the skin, or a lifted wire would look like a handle.
    bow: Float32Array.from(along, (at) => Math.sin((Math.PI * at) / long) ** 2),
  };
}

/**
 * On every so many rows a cable has a point. Those that draw an edge need all of them, and so do loops and the lines that
 * fly off an edge.
 */
function stepOf({ kind, loops }: Spec, { shape }: Skin): number {
  if (kind === 'hair') return 2;
  return kind === 'strong' || kind === 'thrown' || loops ? 1 : shape.step;
}

type Keys = ReturnType<typeof keysOf>;
/** The points of a cable that goes down a limb: one on each row, or on every other one. */
function goDown(keys: Keys, to: number, step: number) {
  const from = keys[0]![0] / 100;
  const rows = rowsBetween(from, to, step);
  const last = rows.length - 1;
  const places = rows.map((row) => PLACES[row]!);
  const begins = (from - places[0]!) / (places[1]! - places[0]!);
  const ends = (to - places[last - 1]!) / (places[last]! - places[last - 1]!);
  [places[0], places[last]] = [from, to];
  const across = places.map((place) => acrossAt(keys, place));
  return { rows, places, across, between: null, begins, ends };
}
/** The points of one that goes across a limb. They lie between two rows. */
function goAcross(keys: Keys) {
  const [first, last] = [keys[0]![1], keys.at(-1)![1]];
  const across = Array.from(
    { length: CROSSING },
    (_, i) => partWay(first, last, i / (CROSSING - 1)) / 100,
  );
  // Its way is read the other way round: how far down it is, so far across.
  const turned = keys.map(([down, at]) => [Math.abs(at - first), down] as const);
  const places = across.map((at) => asShare(acrossAt(turned, Math.abs(at - first / 100))));
  const rows = places.map(rowAt);
  const between = rows.map(
    (row, i) => (places[i]! - PLACES[row]!) / (PLACES[row + 1]! - PLACES[row]!),
  );
  return { rows, places, across, between, begins: 0, ends: 1 };
}

/** A point of a coil that has turned so often, of `turns`: how far beside the middle line it is, and how far along it. */
export function coilAt(
  turned: number,
  turns: number,
  radius: number,
  along: number,
  grows = GROWS,
) {
  const loop = radius * smoothStep(0, grows, Math.min(turned, turns - turned));
  const angle = FULL_TURN * turned;
  return { beside: loop * Math.sin(angle), along: -along * loop * Math.cos(angle) };
}

/** How far the loops of a cable take each of its points along its way and beside it, in pixels, one after the other. */
function loopsOf(
  { from, to, turns, wide }: NonNullable<Spec['loops']>,
  places: readonly number[],
  scale: number,
): Float32Array {
  const [start, end] = [places[0]!, places.at(-1)!];
  return Float32Array.from(
    places.flatMap((place) => {
      const turned = turns * asShare(((place - start) / (end - start) - from) / (to - from));
      const { along, beside } = coilAt(turned, turns, wide * scale, FLAT, GROWS_SOON);
      return [along, beside];
    }),
  );
}

/** Lays a cable in its loops. All its points must be on their way. `opens` is how much wider the loop at a point is just now. */
export function curl(
  points: Float32Array,
  first: number,
  loops: Float32Array,
  opens: (point: number) => number,
): void {
  const last = loops.length / 2 - 1;
  let [beforeX, beforeY] = [points[first * POINT]!, points[first * POINT + 1]!];
  for (let i = 0; i <= last; i++) {
    const at = (first + i) * POINT;
    const [x, y] = [points[at]!, points[at + 1]!];
    const after = i < last ? at + POINT : at;
    const [downX, downY] = [points[after]! - beforeX, points[after + 1]! - beforeY];
    const wide = opens(i) / (Math.hypot(downX, downY) || 1);
    const [along, beside] = [wide * loops[2 * i]!, wide * loops[2 * i + 1]!];
    points[at] = x + downX * along + downY * beside;
    points[at + 1] = y + downY * along - downX * beside;
    [beforeX, beforeY] = [x, y];
  }
}

/** The rows from the one at or above `from` to the first at or below `to`. */
function rowsBetween(from: number, to: number, step: number): number[] {
  const rows = [rowAt(from)];
  do rows.push(Math.min(ROWS - 1, rows.at(-1)! + step));
  while (PLACES[rows.at(-1)!]! < to);
  return rows;
}
