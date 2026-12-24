// Where the leg stands in a room, and how large it is.
import { asShare, partWay } from '../../core/lib/share.ts';
import type { Point, Size } from '../lib/pad.ts';
import { Body, type Stand } from './body.ts';
import { TURN } from './dance.ts';
import { PLACES, ROWS } from './shape.ts';
import { skinAt, type Bend, type Place, type Skin } from './skin.ts';

/** Between a figure and the edges of its room, in pixels. */
export const MARGIN = { above: 6, under: 8, beside: 14 };
/** How far a strong wave throws the free ends up, in centimetres. */
const SWING = 2;
/**
 * The words of the pad stand below its handle, from here to there, and begin 14 pixels right of the middle. The
 * leg ends `good` pixels from the middle, and `most` where it needs the room.
 */
export const WORDS = { from: 12, to: 88, good: -4, most: 12 };
/** In a very narrow and high room it rather stands behind the words than become smaller than this share. */
const LEAST = 0.85;
/** Where the highest cables begin, as a share of the leg. */
const TOP = 0.02;
/** From the back of the grip to the tip of a toe, in heights of its plug, and how much a toe may be foreshortened. */
const TOE_LONG = 3.3;
export const SLENDER = 1.15;
const SHORTEST = 0.5;

/** The same place, counted from a corner. */
export const countedFrom = <P extends Place>(corner: Point = { x: 0, y: 0 }, place: P): P => ({
  ...place,
  ...{ x: place.x - corner.x, y: place.y - corner.y },
});

/** How long a toe looks from here: 1 is its full length. */
export function lookOf(alongX: number, alongY: number, scale: number): number {
  return SLENDER * Math.min(1, Math.max(SHORTEST, Math.hypot(alongX, alongY) / scale));
}

/** Wherever a turn or a tap may bring it. */
const FURTHEST = [-TURN, 0, TURN].flatMap((turn) =>
  [0, 1].map((lift) => ({ turn, lift, give: 0 })),
);

/** The skin from a place on and the toes, wherever these movements bring a leg. The body must be 1 pixel a centimetre. */
export function outlineOf(body: Skin, top: number, bends: readonly Omit<Bend, 'keys'>[]): Point[] {
  const keys = new Float64Array(body.toes.length);
  const points: Point[] = [];
  for (const bend of bends) {
    body.bend({ ...bend, keys });
    for (const edge of [body.frontEdge, body.backEdge])
      for (let row = 0; row < ROWS; row++) {
        if (PLACES[row]! < top) continue;
        const [x, y] = skinAt(body, row, edge[row]!);
        points.push({ x, y });
      }
    body.toes.forEach(({ x, y, alongX, alongY }, i) => {
      const { size } = body.shape.tips[i]!;
      const seen = Math.hypot(alongX, alongY);
      const [toX, toY] = [alongX / seen, alongY / seen];
      const long = size * TOE_LONG * lookOf(alongX, alongY, 1);
      points.push({ x: x + toX * long, y: y + toY * long });
      for (const by of [-size / 2, size / 2]) points.push({ x: x - toY * by, y: y + toX * by });
    });
  }
  return points;
}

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
  const points = outlineOf(new Body({ x: 0, y: 0, scale: 1, pose, lean }), TOP, FURTHEST);
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [top, bottom] = [Math.min(...ys) - SWING, Math.max(...ys)];
  /** Where it stands at this scale: not too far left, not too far right for the words, and how low. */
  const placed = (scale: number) => {
    // It stands on the lower edge, where the buttons begin.
    const y = room.height - MARGIN.under - bottom * scale;
    const besideWords = xs.filter((_, i) => {
      const below = ys[i]! * scale + y - handle;
      return below > WORDS.from && below < WORDS.to;
    });
    const free = room.width / 2 - Math.max(...besideWords) * scale;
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
  return { scale, pose, lean, y, x: Math.max(leftmost, Math.min(middle, free + WORDS.good)) };
}
