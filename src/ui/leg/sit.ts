// Where two crossed legs sit in a room, and from where they are seen.
import type { Point } from '../lib/pad.ts';
import { Body, type Pose, type View } from './body.ts';
import type { Steps } from './design.ts';
import type { Room } from './room.ts';
import { CROSSING, RAD, SITTING } from './shape.ts';
import type { Skin } from './skin.ts';
import { countedFrom, MARGIN, outlineOf } from './stand.ts';

/** How far a strong wave throws the free ends up, and the hip on the left out, in centimetres. On the right are toes. */
const WAVES = { up: 0.8, left: 1 };
/** The first place on the legs that counts. */
const TOP = 0.03;

type Way = readonly [right: number, up: number, near: number];
/** Which way the shin and the thigh of a leg go, from the hip to the foot, as we see them. They need not be 1 long. */
interface Sits {
  readonly thigh: Way;
  readonly shin: Way;
  /** Of the person who sits there and looks at us. */
  readonly side: 'left' | 'right';
  readonly ankle: number;
  readonly toes: number;
  readonly hip: number;
  /** Where the knee is, in centimetres: to the right and down. */
  readonly knee: Point;
}
/** The leg on top, and the one below it. */
const POSES: readonly [Sits, Sits] = [
  {
    ...{ thigh: [0.36, 0.25, 0.9], shin: [0.27, -0.93, -0.2], side: 'right' },
    ...{ ankle: 48, toes: 10, hip: 140, knee: { x: 6.6, y: -14.1 } },
  },
  {
    ...{ thigh: [-0.45, -0.16, 0.87], shin: [0.05, -0.95, -0.3], side: 'left' },
    ...{ ankle: 52, toes: 10, hip: 140, knee: { x: 0, y: 0 } },
  },
];

const dot = (a: Way, b: Way) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sum = (a: Way, b: Way, times: number): Way => [
  a[0] + times * b[0],
  a[1] + times * b[1],
  a[2] + times * b[2],
];
const oneLong = (a: Way): Way => sum([0, 0, 0], a, 1 / Math.sqrt(dot(a, a)));

/** How a leg that goes these two ways is bent at the knee, and how its three directions look from here. */
function seen({ thigh, shin, side, ...pose }: Sits): { pose: Pose; view: View } {
  const up = oneLong(sum([0, 0, 0], shin, -1));
  const ahead = oneLong(thigh);
  const forward = oneLong(sum(ahead, up, -dot(ahead, up)));
  const knee = Math.atan2(dot(ahead, forward), -dot(ahead, up)) / RAD;
  const across: Way = [
    up[1] * forward[2] - up[2] * forward[1],
    up[2] * forward[0] - up[0] * forward[2],
    up[0] * forward[1] - up[1] * forward[0],
  ];
  const inward = side === 'right' ? across : sum([0, 0, 0], across, -1);
  return {
    pose: { ...pose, knee },
    view: [forward[0], up[0], inward[0], -forward[1], -up[1], -inward[1]],
  };
}
const SEEN = POSES.map((pose, leg) => ({
  ...{ ...seen(pose), at: pose.knee, shape: leg ? SITTING : CROSSING },
}));

/** How two legs sit in any room, when the music may bend each of them so far. */
export function seatFor(furthest: readonly [Steps['furthest'], Steps['furthest']]) {
  const points = SEEN.flatMap(({ pose, view, at, shape }, leg) => {
    const body = new Body({ ...at, scale: 1, lean: 0, pose, view }, shape);
    return outlineOf(body, TOP, furthest[leg]!);
  });
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
  const [left, right] = [Math.min(...xs) - WAVES.left, Math.max(...xs)];
  const [top, bottom] = [Math.min(...ys) - WAVES.up, Math.max(...ys)];
  /** They are as large as the room allows, and in the middle of it. They are never squeezed. */
  return (room: Room, corner?: Point): Skin[] => {
    const scale = Math.min(
      (room.width - 2 * MARGIN.beside) / (right - left),
      (room.height - MARGIN.above - MARGIN.under) / (bottom - top),
    );
    const x = room.width / 2 - ((left + right) / 2) * scale;
    const y = room.height - MARGIN.under - bottom * scale;
    return SEEN.map(({ pose, view, at, shape }) => {
      const stand = { x: x + at.x * scale, y: y + at.y * scale, scale, lean: 0, pose, view };
      return new Body(countedFrom(corner, stand), shape);
    });
  };
}
