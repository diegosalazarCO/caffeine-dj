// The shape of the leg in centimetres, from the side, and the rows down its skin at which it is worked out.
import { asShare, partWay, smoothStep } from '../../core/lib/share.ts';

export const RAD = Math.PI / 180;
const [THIGH, KNEECAP, SHIN, FOOT] = [0, 1, 2, 3];
/**
 * Cuts through the leg, from the thigh to where the toes begin: the bone, where the cut crosses the front and the
 * back (forward and up), and half its width. Thigh and shin count from the knee, the foot from the ankle.
 */
export const SLICES = [
  [THIGH, 8.6, 44, -8.6, 44, 8.1],
  [THIGH, 8.9, 32, -8.7, 32, 8],
  [THIGH, 8, 20, -7.7, 20, 7],
  [THIGH, 6.3, 10, -5.8, 10, 5.5],
  [KNEECAP, 5.4, 1.5, -4.2, 1, 4.6],
  [SHIN, 3.9, -6, -5.2, -6, 4.3],
  [SHIN, 3.4, -14, -7.5, -13, 5],
  [SHIN, 2.7, -23, -6.1, -23, 4.1],
  [SHIN, 2.2, -32, -3.5, -32, 2.7],
  [SHIN, 2, -38.5, -2.5, -38.5, 2.1],
  [FOOT, 2.9, 3.5, -4.5, 0.4, 2.3],
  [FOOT, 4.3, 3.1, -4.1, -1.5, 2.5],
  [FOOT, 5.6, 2.6, -3.5, -4, 2.7],
  [FOOT, 6.9, 2, -1.9, -5.6, 2.9],
  [FOOT, 8.4, 1.2, 1.3, -5.5, 3],
  [FOOT, 10.4, 0.1, 5.8, -4.1, 3.4],
  [FOOT, 12.9, -1.7, 11.2, -4.9, 4.2],
  [FOOT, 15.3, -3.2, 14.7, -5.3, 4.6],
] as const;
/** From the knee to the ankle, and from the knee to the hip. */
export const [SHIN_LONG, THIGH_LONG] = [46, 44];
/** Where the toes begin, on the foot. */
export const BALL = { x: 15.7, y: -4.1 };
/** When the hip gives way, the knee goes forward by this part of it. */
const KNEE_GIVES = 0.45;

/** A slice in a pose has so many numbers: front x and y, back x and y, half its width. */
export const CUT = 5;
export const LAST = SLICES.length - 1;

/** Bends the slices at the joints, whose angles are in degrees. `give` is how far the hip has given way, in centimetres. */
export function poseInto(cuts: Float64Array, knee: number, ankle: number, give: number): void {
  for (let i = 0; i <= LAST; i++) {
    const slice = SLICES[i]!;
    const bone = slice[0];
    // The hip lies behind the knee when it bends.
    const degrees =
      bone === THIGH ? knee : bone === KNEECAP ? knee / 2 : bone === SHIN ? 0 : -ankle;
    const [sin, cos] = [Math.sin(degrees * RAD), Math.cos(degrees * RAD)];
    // The foot stays where it is, and the more of the leg is below a place, the more that gives way.
    const given = bone === FOOT ? 0 : give * asWeight(i);
    const [ahead, up] = [
      bone === KNEECAP ? KNEE_GIVES * give : 0,
      bone === FOOT ? -SHIN_LONG : -given,
    ];
    cuts[i * CUT] = slice[1] * cos - slice[2] * sin + ahead;
    cuts[i * CUT + 1] = slice[1] * sin + slice[2] * cos + up;
    cuts[i * CUT + 2] = slice[3] * cos - slice[4] * sin + ahead;
    cuts[i * CUT + 3] = slice[3] * sin + slice[4] * cos + up;
    cuts[i * CUT + 4] = slice[5];
  }
}
/** 1 for the slices of the thigh, and less and less down to the ankle. */
const asWeight = (slice: number) => 1 - smoothStep(3, 10, slice);

/** How far down the leg each slice is, from 0 to 1. Measured once, so that no cable slides while a joint bends. */
const DOWN: readonly number[] = (() => {
  const cuts = new Float64Array(SLICES.length * CUT);
  poseInto(cuts, 12, 42, 0);
  const at = [0];
  for (let i = 1; i <= LAST; i++) {
    const moved = (k: number) => cuts[i * CUT + k]! - cuts[(i - 1) * CUT + k]!;
    const middle = Math.hypot(moved(0) + moved(2), moved(1) + moved(3)) / 2;
    const edges = Math.hypot(moved(0), moved(1)) + Math.hypot(moved(2), moved(3));
    at.push(at[i - 1]! + (middle + edges / 2) / 2);
  }
  return at.map((length) => length / at.at(-1)!);
})();
/** Where the knee and the ankle are, as a share of the leg. */
export const [KNEE, ANKLE] = [DOWN[4]!, DOWN[10]!];

/** The skin is worked out at so many places. */
export const ROWS = 104;
/** How far down each of them is, from 0 to 1: closer together at the heel and the knee, where the leg bends the most. */
export const PLACES: readonly number[] = (() => {
  const FINE = 4000;
  const near = (s: number, at: number, width: number) => Math.exp(-(((s - at) / width) ** 2));
  const dense = (s: number) =>
    1 + 2.6 * near(s, ANKLE + 0.035, 0.075) + 0.7 * near(s, KNEE + 0.02, 0.09);
  const sums = [0];
  for (let i = 1; i <= FINE; i++) sums.push(sums[i - 1]! + dense(i / FINE));
  let i = 0;
  return Array.from({ length: ROWS }, (_, row) => {
    const goal = (row / (ROWS - 1)) * sums[FINE]!;
    while (i < FINE - 1 && sums[i + 1]! < goal) i++;
    return Math.min(1, (i + (goal - sums[i]!) / (sums[i + 1]! - sums[i]!)) / FINE);
  });
})();

/** The last row that is not below a place. */
export function rowAt(place: number): number {
  let row = 0;
  while (row < ROWS - 2 && PLACES[row + 1]! <= place) row++;
  return row;
}

/** In the hollow above the heel the skin is rounded off over this share of the leg, or it would have a corner there. */
const ROUND_HOLLOW = 0.037;
/** How much each slice counts for each row: a smooth way through all slices (Catmull-Rom). */
export const WEIGHTS: Float64Array = (() => {
  const weights = new Float64Array(ROWS * SLICES.length);
  const add = (row: number, place: number, share: number) => {
    let i = 0;
    while (i < LAST - 1 && DOWN[i + 1]! < place) i++;
    const span = DOWN[i + 1]! - DOWN[i]!;
    const t = (place - DOWN[i]!) / span;
    const over = smoothStep(0, 1, t);
    const [before, after] = [Math.max(0, i - 1), Math.min(LAST, i + 2)];
    const slopeA = (t * (1 - t) * (1 - t) * span) / (DOWN[i + 1]! - DOWN[before]!);
    const slopeB = (-t * t * (1 - t) * span) / (DOWN[after]! - DOWN[i]!);
    const give = (slice: number, by: number) =>
      (weights[row * SLICES.length + slice]! += share * by);
    give(before, -slopeA);
    give(i, 1 - over - slopeB);
    give(i + 1, over + slopeA);
    give(after, slopeB);
  };
  const LOOKS = 8;
  const bell = (look: number) => Math.exp(-((look / 4) ** 2));
  let all = 0;
  for (let look = -LOOKS; look <= LOOKS; look++) all += bell(look);
  for (let row = 0; row < ROWS; row++) {
    const place = PLACES[row]!;
    // Not further down, or the heel itself would become flat.
    const soft = ROUND_HOLLOW * smoothStep(0.7, 0.8, place) * (1 - smoothStep(0.83, 0.9, place));
    for (let look = -LOOKS; look <= LOOKS; look++)
      add(row, asShare(place + (look / 4) * soft), bell(look) / all);
  }
  return weights;
})();

/** How far a wave may push a cable, in centimetres. The free ends swing the most, and the toes hold still. */
export const REACH = PLACES.map((s) => {
  const thigh = partWay(3.4, 2, smoothStep(0, 0.3, s));
  return partWay(thigh, 1.1, smoothStep(KNEE + 0.1, ANKLE, s)) * (1 - smoothStep(ANKLE, 0.95, s));
});

/**
 * The big toe first: how far it starts ahead of the ball on the floor, to the inner side and above it, how
 * it points outward, the height of its plug, and the share of the leg where its cables leave the foot.
 */
export const TOES = [
  { ahead: 0.7, inward: 3.9, above: 0, out: 3, size: 2.05, leaves: 0.95 },
  { ahead: 1.7, inward: 1.25, above: 0.8, out: 0, size: 1.36, leaves: 0.93 },
  { ahead: 1.3, inward: -0.85, above: 1.5, out: -3, size: 1.24, leaves: 0.885 },
  { ahead: 0.4, inward: -2.8, above: 2.1, out: -6, size: 1.13, leaves: 0.88 },
  { ahead: -0.9, inward: -4.6, above: 2.6, out: -10, size: 1.02, leaves: 0.885 },
] as const;
