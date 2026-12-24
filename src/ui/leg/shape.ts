// The shape of a leg in centimetres, from the side, and the rows down its skin at which it is worked out. One leg
// stands, and one sits: there the thigh is shorter, the hip belongs to it, and the skin folds behind the knee.
import { asShare, partWay, smoothStep } from '../../core/lib/share.ts';

export const RAD = Math.PI / 180;
const [HIP, THIGH, KNEECAP, SHIN, FOOT] = [-1, 0, 1, 2, 3];
/**
 * A cut through the leg: the bone, where the cut crosses the front and the back (forward and up), half its width, and
 * how far its middle lies to the inner side. Thigh and shin count from the knee, the hip and the foot from their joint.
 */
type Slice = readonly [
  bone: number,
  frontX: number,
  frontY: number,
  backX: number,
  backY: number,
  half: number,
  inward?: number,
];
/** The slices go from the thigh, or from the hip, to where the toes begin. */
const STANDS: readonly Slice[] = [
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
];
/** From the lower half of the shin on, a leg that sits is the same. */
const SHARED = STANDS.slice(-10);
/**
 * Behind the knee the thigh lies on the calf, so there the slices meet in one place. `leans` is how
 * far the hip lies further inward for each centimetre up: a thigh that crosses the other one comes out of it aslant.
 * `fuller` is what the other leg presses the calf to the sides.
 */
const sits = (leans: number, fuller: number): readonly Slice[] => [
  [HIP, -2.4, 23, -8.2, 22, 6.6, 0.4 + 21 * leans],
  [HIP, -2.6, 17, -9, 16, 6.3, 0.6 + 16.5 * leans],
  [HIP, -2, 11.5, -9.4, 9, 6.8, 0.4 + 10 * leans],
  [HIP, 0.5, 6, -9, 1, 7.3, 2.6 * leans],
  [THIGH, 7.4, 25, -7.8, 29, 7.4, 0],
  [THIGH, 7.5, 19, -7.8, 23, 7.3, 0],
  [THIGH, 7.1, 13, -7.6, 18, 7, 0],
  [THIGH, 6.4, 7, -7.3, 12.5, 6.4, 0],
  [KNEECAP, 5.8, 1.2, -11, 0.6, 5.7, 0],
  [SHIN, 4.4, -6, -7.4, -10.5, 5.2 + 0.7 * fuller, 0],
  [SHIN, 3.6, -14, -8, -15.5, 5.5 + fuller, 0],
  [SHIN, 2.8, -23, -6.4, -23, 4.5 + 0.6 * fuller, 0],
  ...SHARED,
];
/** From the knee to the ankle, and from the knee to the hip. */
export const [SHIN_LONG, THIGH_LONG] = [46, 44];
/** The thigh of a leg that sits comes towards us. As long as the other one, its hip would stand out far beside the knees. */
const SEATED_THIGH_LONG = 32;
/** Where the toes begin, on the foot. */
export const BALL = { x: 15.7, y: -4.1 };
/** When the hip gives way, the knee goes forward by this part of it. */
const KNEE_GIVES = 0.45;

/** A slice in a pose has so many numbers: front x and y, back x and y, half its width, how far it lies inward. */
export const CUT = 6;

/** How the joints stand, in degrees. */
export interface Joints {
  /** 0 is a straight leg, 90 a leg that sits. */
  readonly knee: number;
  /** 0 is a foot flat on the floor, 70 a dancer's. */
  readonly ankle: number;
  /** How far the hip bends the other way. Only for a leg that has one. */
  readonly hip?: number;
}

/** Bends the slices at the joints. `give` is how far the hip has given way, in centimetres. Only a leg that stands does. */
export function poseInto(
  cuts: Float64Array,
  slices: readonly Slice[],
  { knee, ankle, hip = 0 }: Joints,
  give: number,
): void {
  slices.forEach(([bone, frontX, frontY, backX, backY, half, inward = 0], i) => {
    // The hip lies behind the knee when it bends.
    const degrees = { [HIP]: knee - hip, [THIGH]: knee, [KNEECAP]: knee / 2, [SHIN]: 0 }[bone];
    const turned = (degrees ?? -ankle) * RAD;
    const [sin, cos] = [Math.sin(turned), Math.cos(turned)];
    // The foot stays where it is, and the more of the leg is below a place, the more that gives way.
    const given = bone === FOOT ? 0 : give * asWeight(i);
    let [ahead, up] = [
      bone === KNEECAP ? KNEE_GIVES * give : 0,
      bone === FOOT ? -SHIN_LONG : -given,
    ];
    if (bone === HIP) {
      ahead -= SEATED_THIGH_LONG * Math.sin(knee * RAD);
      up += SEATED_THIGH_LONG * Math.cos(knee * RAD);
    }
    cuts[i * CUT] = frontX * cos - frontY * sin + ahead;
    cuts[i * CUT + 1] = frontX * sin + frontY * cos + up;
    cuts[i * CUT + 2] = backX * cos - backY * sin + ahead;
    cuts[i * CUT + 3] = backX * sin + backY * cos + up;
    cuts[i * CUT + 4] = half;
    cuts[i * CUT + 5] = inward;
  });
}
/** 1 for the slices of the thigh, and less and less down to the ankle. */
const asWeight = (slice: number) => 1 - smoothStep(3, 10, slice);

/** How far down the leg each slice is, from 0 to 1. Measured once, so that no cable slides while a joint bends. */
const DOWN: readonly number[] = (() => {
  const cuts = new Float64Array(STANDS.length * CUT);
  poseInto(cuts, STANDS, { knee: 12, ankle: 42 }, 0);
  const at = [0];
  for (let i = 1; i < STANDS.length; i++) {
    const moved = (k: number) => cuts[i * CUT + k]! - cuts[(i - 1) * CUT + k]!;
    const middle = Math.hypot(moved(0) + moved(2), moved(1) + moved(3)) / 2;
    const edges = Math.hypot(moved(0), moved(1)) + Math.hypot(moved(2), moved(3));
    at.push(at[i - 1]! + (middle + edges / 2) / 2);
  }
  return at.map((length) => length / at.at(-1)!);
})();
const firstOf = (joint: number) => DOWN[STANDS.findIndex(([bone]) => bone === joint)]!;
/** Where the knee and the ankle are, as a share of the leg. */
export const [KNEE, ANKLE] = [firstOf(KNEECAP), firstOf(FOOT)];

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
/** Not further down, or the heel itself would become flat. */
const hollow = (place: number) =>
  ROUND_HOLLOW * smoothStep(0.7, 0.8, place) * (1 - smoothStep(0.83, 0.9, place));
/** The hip and the knee of a leg that sits turn so sharply that they are rounded off as well. */
const ROUND_BENDS = 0.024;
const bends = (place: number) =>
  ROUND_BENDS * smoothStep(0, 0.05, place) * (1 - smoothStep(0.5, 0.58, place));
/**
 * How much each slice counts for each row: a smooth way through all slices (Catmull-Rom). `down` is where each is, and
 * `softAt` how far around a place the skin is rounded off.
 */
export function weigh(down: readonly number[], softAt: (place: number) => number): Float64Array {
  const last = down.length - 1;
  const weights = new Float64Array(ROWS * down.length);
  const add = (row: number, place: number, share: number) => {
    let i = 0;
    while (i < last - 1 && down[i + 1]! < place) i++;
    const span = down[i + 1]! - down[i]!;
    const t = (place - down[i]!) / span;
    const over = smoothStep(0, 1, t);
    const [before, after] = [Math.max(0, i - 1), Math.min(last, i + 2)];
    const slopeA = (t * (1 - t) * (1 - t) * span) / (down[i + 1]! - down[before]!);
    const slopeB = (-t * t * (1 - t) * span) / (down[after]! - down[i]!);
    const give = (slice: number, by: number) => (weights[row * down.length + slice]! += share * by);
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
    const soft = softAt(place);
    for (let look = -LOOKS; look <= LOOKS; look++)
      add(row, asShare(place + (look / 4) * soft), bell(look) / all);
  }
  return weights;
}

/** What sits at the end of a limb: a toe, or a plug at the end of an arm. */
export interface Tip {
  /** The height of its plug, in centimetres. */
  readonly size: number;
  /** The share of the limb where its cables leave the skin. */
  readonly leaves: number;
  /** What it answers to, from 0 (kick) to 11 (cymbals). */
  readonly voice: number;
  /** A finger ends in a long nail and not in a plug. */
  readonly nail?: boolean;
}

/** What makes the cables of one limb different from those of another, besides where they lie. */
export interface Form {
  readonly tips: readonly Tip[];
  /** How large it is against a leg, which is 1. On a small limb the plug of a mix is smaller, and all that is soft is shorter. */
  readonly size: number;
  /** For each row how far a wave may push a cable, in centimetres. */
  readonly reach: readonly number[];
  /** For each row how much of its swing a string has there, from 0 to 1. */
  readonly lively: readonly number[];
  /** On every so many rows a cable in the middle of the limb has a point. */
  readonly step: number;
  /** By how much of their width cables are finer at a place, if it is slim there. */
  readonly slim: (place: number) => number;
  /** The free ends at its beginning open a little, by up to this part of the radius. */
  readonly opensTop: number;
  /** How much a cable cuts the corner at a place and so far across, from 0 to 1, as it is stiff. */
  readonly cuts: (place: number, across: number) => number;
}

/** The slices of a leg, and how much each of them counts for each row, one row after the other. */
export interface Shape extends Form {
  readonly slices: readonly Slice[];
  readonly weights: Float64Array;
}
/**
 * The big toe first: how far it starts ahead of the ball on the floor, to the inner side and above it, how
 * it points outward, the height of its plug, the share of the leg where its cables leave the foot, and
 * what it answers to: the toes are five keys, from the bass in the big one to the treble.
 */
export const TOES = [
  { ahead: 0.7, inward: 3.9, above: 0, out: 3, size: 2.05, leaves: 0.95, voice: 0 },
  { ahead: 1.7, inward: 1.25, above: 0.8, out: 0, size: 1.36, leaves: 0.93, voice: 3 },
  { ahead: 1.3, inward: -0.85, above: 1.5, out: -3, size: 1.24, leaves: 0.885, voice: 5 },
  { ahead: 0.4, inward: -2.8, above: 2.1, out: -6, size: 1.13, leaves: 0.88, voice: 7 },
  { ahead: -0.9, inward: -4.6, above: 2.6, out: -10, size: 1.02, leaves: 0.885, voice: 10 },
] as const;
/** What all legs have in common. */
const LEG = {
  ...{ tips: TOES, size: 1 },
  step: 1,
  // The ankle is slim, so cables are finer there.
  slim: (s: number) =>
    0.3 * smoothStep(KNEE + 0.08, ANKLE - 0.04, s) - 0.12 * smoothStep(ANKLE, 0.95, s),
  opensTop: 0.09,
  // The outline does not cut the corner of the ankle, or the heel would become flat.
  cuts: (s: number, across: number) =>
    smoothStep(ANKLE - 0.06, ANKLE - 0.02, s) *
    (1 - smoothStep(0.92, 0.95, s)) *
    smoothStep(0.1, 0.3, Math.min(across, 1 - across)),
};
/** The free ends swing the most, and the toes hold still. */
const REACH = PLACES.map((s) => {
  const thigh = partWay(3.4, 2, smoothStep(0, 0.3, s));
  return partWay(thigh, 1.1, smoothStep(KNEE + 0.1, ANKLE, s)) * (1 - smoothStep(ANKLE, 0.95, s));
});
export const STANDING: Shape = {
  ...LEG,
  ...{ slices: STANDS, weights: weigh(DOWN, hollow) },
  ...{ reach: REACH, lively: PLACES.map(() => 1) },
};
/**
 * How far down each of its slices is. Its hip and its knee turn sharply, so they have more rows than they are long. The
 * ankle is as far down as in the other leg.
 */
const SITS_DOWN = [0, 0.05, 0.11, 0.18, 0.27, 0.33, 0.38, 0.43, 0.48, 0.54, 0.59, 0.645];
/**
 * Whoever sits dances with the lower legs and the feet, and the hips hardly move. So the waves are low there and grow over
 * the knee, and the strings swing in full from there on.
 */
const SEATED_REACH = PLACES.map((s) => {
  const calf = partWay(0.8, 2.2, smoothStep(0.36, KNEE + 0.14, s));
  return partWay(calf, 1.5, smoothStep(0.68, ANKLE, s)) * (1 - smoothStep(ANKLE + 0.02, 0.96, s));
});
const SEATED_LIVELY = PLACES.map((s) => partWay(0.3, 1, smoothStep(0.36, KNEE + 0.12, s)));
function sitting(leans: number, fuller: number): Shape {
  const down = [...SITS_DOWN, ...DOWN.slice(-SHARED.length)];
  return {
    ...LEG,
    ...{ slices: sits(leans, fuller), weights: weigh(down, (at) => hollow(at) + bends(at)) },
    ...{ reach: SEATED_REACH, lively: SEATED_LIVELY },
  };
}
export const SITTING = sitting(0, 0);
export const CROSSING = sitting(0.45, 1);
