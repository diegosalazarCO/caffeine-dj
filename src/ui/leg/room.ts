// Where the leg may be: the part of the room that it can reach, and the walls that no point goes through.
import { partWay, smoothStep } from '../../core/lib/share.ts';
import type { Size } from '../lib/pad.ts';
import { Body, type Bend, type Stand } from './body.ts';
import { POINT, type Scene } from './scene.ts';
import { ROWS, TOES, type Shape } from './shape.ts';

/** The room of the leg, in pixels, and how high the handle of the pad is in it. The words stand below that. */
export type Room = Size & { readonly handle: number };

/** How far around the skin the leg may reach, in centimetres: waves, and what a hit throws off it. */
const REACHES_OUT = 7;
/** Between the leg and the edge of its room, in pixels. */
const EDGE = 2;
/** The tip of a plug that runs round the heel in a mix may reach so far below the room, in pixels. */
const BELOW = 24;
/** A wall around the words, a few pixels from them. They stand between these two depths below the handle, and begin so far right of the middle. In pixels. */
const WORDS = { from: 8, to: 90, right: 10 };

/** Where no point may be. All in pixels of the canvas. */
export interface Walls {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  /** The words of the pad stand right of `words` between these two heights. */
  readonly words: number;
  readonly from: number;
  readonly to: number;
}
/** So far before a wall a cable begins to give way, and so far above and below the words, in pixels. */
const GIVES = 8;
const BESIDE_WORDS = 40;

/** What a room has to know of a leg: its shape, and the furthest that the music may ever bend it. */
interface Bends {
  readonly shape: Shape;
  readonly steps: { readonly furthest: readonly Omit<Bend, 'keys'>[] };
}
/** Everywhere the legs may ever be. */
export function boxOf(legs: readonly Bends[], stands: readonly Stand[], room: Room): Scene['box'] {
  const keys = new Float64Array(TOES.length);
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
  const cover = (x: number, y: number, beside: number, above: number) => {
    left = Math.min(left, x - beside);
    right = Math.max(right, x + beside);
    top = Math.min(top, y - above);
    bottom = Math.max(bottom, y + above);
  };
  legs.forEach(({ shape, steps }, leg) => {
    const body = new Body(stands[leg]!, shape);
    const { scale } = body.stand;
    const around = REACHES_OUT * scale;
    for (const bent of steps.furthest) {
      body.bend({ ...bent, keys });
      for (let row = 0; row < ROWS; row++)
        cover(
          body.middleX[row]!,
          body.middleY[row]!,
          Math.hypot(body.frontX[row]!, body.sideX[row]!) + around,
          Math.hypot(body.frontY[row]!, body.sideY[row]!) + around,
        );
      for (const { x, y } of body.toes) cover(x, y, 9 * scale, 9 * scale);
    }
  });
  const [x, y] = [Math.max(0, Math.floor(left)), Math.max(0, Math.floor(top))];
  return {
    ...{ x, y },
    width: Math.min(room.width, Math.ceil(right)) - x,
    height: Math.min(room.height + BELOW, Math.ceil(bottom)) - y,
  };
}

/** `sparesWords` is whether there is a wall around the words of the pad. */
export function wallsOf(box: Scene['box'], room: Room, sparesWords: boolean): Walls {
  return {
    left: EDGE - box.x,
    right: room.width - EDGE - box.x,
    top: EDGE - box.y,
    bottom: room.height - EDGE - box.y,
    words: sparesWords ? room.width / 2 + WORDS.right - box.x : Infinity,
    from: room.handle + WORDS.from - box.y,
    to: room.handle + WORDS.to - box.y,
  };
}

/**
 * Nothing leaves the room, and nothing runs behind the words. The nearer to a wall, the softer it gives way.
 * `least` is half the height of a plug on the cable.
 */
export function keepIn(
  points: Float32Array,
  first: number,
  count: number,
  least: number,
  walls: Walls,
): void {
  for (let at = first * POINT; at < (first + count) * POINT; at += POINT) {
    const half = Math.max(least, points[at + 2]!);
    const y = points[at + 1]!;
    let x = below(points[at]!, walls.right - half);
    if (y > walls.from - BESIDE_WORDS && y < walls.to + BESIDE_WORDS) {
      const beside =
        smoothStep(walls.from - BESIDE_WORDS, walls.from, y) *
        (1 - smoothStep(walls.to, walls.to + BESIDE_WORDS, y));
      x = partWay(x, below(x, walls.words - half), beside);
    }
    points[at] = -below(-x, -(walls.left + half));
    points[at + 1] = -below(-below(y, walls.bottom - half), -(walls.top + half));
  }
}

/** `value`, but never more than `most`: the nearer it comes, the softer it stops. */
function below(value: number, most: number): number {
  const over = value - most + GIVES;
  return over > 0 ? most - GIVES * Math.exp(-over / GIVES) : value;
}
