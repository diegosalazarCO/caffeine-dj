// What the tests of the figure share: rooms, music that is easy to foresee, and what can be seen of a scene.
import {
  DELAY,
  FULL_TURN,
  liftAt,
  nodAt,
  rippleOf,
  rollAt,
  STILL,
  strengthAt,
  TURN,
  waveOf,
  type Movement,
} from './dance.ts';
import { TURN_BEATS } from './dancer.ts';
import type { Design } from './design.ts';
import { Figure } from './figure.ts';
import type { Cable } from './lay.ts';
import { ONE_LEG } from './one-leg.ts';
import { CABLES, PARTS, PIECE, POINT, REACHES, SKIN, STYLE, type Scene } from './scene.ts';
import type { Ears } from './sounds.ts';

/** The page above the buttons, and how high the handle of the pad is in it. */
export const ROOMS = [
  { on: 'a phone', width: 390, height: 724, handle: 494 },
  { on: 'a phone with the bars of Safari', width: 390, height: 544, handle: 404 },
  { on: 'a small phone', width: 320, height: 448, handle: 339 },
  { on: 'a long phone', width: 360, height: 760, handle: 512 },
  { on: 'a long and large phone', width: 412, height: 840, handle: 552 },
  { on: 'a phone on its side', width: 844, height: 318, handle: 236 },
  { on: 'the smallest phone on its side', width: 568, height: 200, handle: 177 },
  { on: 'a tablet', width: 820, height: 1048, handle: 716 },
  { on: 'a small Mac', width: 1100, height: 676, handle: 578 },
  { on: 'a Mac', width: 1440, height: 816, handle: 648 },
  { on: 'a large screen', width: 2560, height: 1216, handle: 848 },
  { on: 'a very wide screen', width: 3440, height: 1216, handle: 848 },
] as const;
export const [PHONE, MAC] = [ROOMS[0], ROOMS[9]];
/** Where the plugs of a mix have the least room beside the words. */
export const TIGHT_ROOMS = [ROOMS[3], ROOMS[4]];
/** Where a mix comes closest to the left and the right edge and the bottom of what is painted, one after the other. */
export const EDGE_ROOMS = [ROOMS[6], ROOMS[3], ROOMS[11]];

export const SILENCE: Ears = { level: () => 0, thrill: () => 0 };

/** All voices strike together, every `everyS` from the start on, or only once. */
export class Strikes implements Ears {
  nowS = 0;
  private readonly everyS: number;

  constructor(everyS = Infinity) {
    this.everyS = everyS;
  }

  level(_voice: number, agoS: number): number {
    const atS = this.nowS - agoS;
    if (atS < 0) return 0;
    const sinceS = atS % this.everyS;
    return sinceS < 0.03 ? sinceS / 0.03 : Math.exp(-(sinceS - 0.03) / 0.1);
  }

  thrill(): number {
    return 1;
  }
}

/** What the leg does `beats` after the start of a song, at 120 beats a minute. */
export function danceAt(beats: number, id = 'toccata'): Movement {
  const place = { beat: beats, beatsPerBar: 4 };
  return {
    turn: TURN * Math.sin((FULL_TURN * beats) / TURN_BEATS),
    lift: liftAt(place),
    ...{ nod: nodAt(place), slowNod: nodAt({ ...place, beat: beats / 2 }), roll: rollAt(place) },
    live: rippleOf(waveOf(id), beats, (along) =>
      strengthAt({ ...place, beat: beats - DELAY * along }),
    ),
    ...{ next: null, mixed: 0, mix: null, energy: 1 },
  };
}

/** Something round that can be seen: a place on a cable or on a part, in pixels of the room, and half its width. */
export interface Mark {
  readonly x: number;
  readonly y: number;
  readonly half: number;
  readonly style: number;
}

/** What each kind of part is called, and whether it sits around its cable. */
const PART_NAMES = new Map(
  (Object.keys(PARTS) as (keyof typeof PARTS)[]).map((name) => [
    PARTS[name] as number,
    { reach: REACHES[name], around: ['bead', 'ring', 'knob', 'cuff'].includes(name) },
  ]),
);
const [AROUND, ALONG] = [
  [-1, 0, 1],
  [0, 0.4, 1],
];

/**
 * Shows everything that is drawn of a scene, also where the skin of a leg in front hides it: x and y in pixels of the
 * room, half the width and the style. It makes no list, so a test can look at every picture of a long dance.
 */
export function eachMark(
  { box, points, styles, pieces }: Scene,
  see: (x: number, y: number, half: number, style: number) => void,
): void {
  for (let piece = 0; piece < pieces.length; piece += PIECE) {
    const first = pieces[piece]! * POINT;
    const style = pieces[piece + 1]!;
    const kind = styles[style * STYLE]!;
    if (kind === SKIN) continue;
    if (kind < PARTS.jack) {
      const from = styles[style * STYLE + 5]!;
      const to = styles[style * STYLE + 6]!;
      for (let at = first + POINT; at <= first + 2 * POINT; at += POINT)
        if ((points[at + 3]! <= from || points[at + 3]! >= to) && points[at + 2]! > 0)
          see(points[at]! + box.x, points[at + 1]! + box.y, points[at + 2]!, style);
      continue;
    }
    // A kind that there is not gives marks that are nowhere. So the test that looks at them fails, and not its whole file.
    const { reach: reaches, around } = PART_NAMES.get(kind) ?? { reach: NaN, around: false };
    const [half, look] = [points[first + POINT]!, points[first + POINT + 1]!];
    const reach = 2 * half * look * reaches;
    for (const share of around ? AROUND : ALONG) {
      // The metal at the end of a plug is thinner than its grip.
      const wide = around || share < 1 ? half : 0.5 * half;
      const far = share * Math.max(0, reach - wide);
      if (wide > 0)
        see(
          points[first]! + points[first + 2]! * far + box.x,
          points[first + 1]! + points[first + 3]! * far + box.y,
          wide,
          style,
        );
    }
  }
}

/** The same as a list. */
export function marksOf(scene: Scene): Mark[] {
  const marks: Mark[] = [];
  eachMark(scene, (x, y, half, style) => marks.push({ x, y, half, style }));
  return marks;
}

/**
 * How far everything that is drawn reaches to each side, in pixels of the room. `beside` is how far to the right it
 * reaches between two heights, if they are given.
 */
export function edgesOf(scene: Scene, fromY = Infinity, toY = -Infinity) {
  const edges = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  let beside = -Infinity;
  eachMark(scene, (x, y, half) => {
    edges.left = Math.min(edges.left, x - half);
    edges.right = Math.max(edges.right, x + half);
    edges.top = Math.min(edges.top, y - half);
    edges.bottom = Math.max(edges.bottom, y + half);
    if (y > fromY && y < toY) beside = Math.max(beside, x + half);
  });
  return { ...edges, beside };
}

/**
 * How much room a figure has left, in pixels: to each edge of the room and of the canvas, and to what the words of the pad
 * need, below and to the right of its handle. With nothing or less at one of them, something is cut or lies on the words.
 */
export function roomLeftIn(scene: Scene, room: (typeof ROOMS)[number], sparesWords = true) {
  const { box } = scene;
  const edges = edgesOf(scene, room.handle + 10, room.handle + 88);
  return {
    left: edges.left - Math.max(0, box.x),
    right: Math.min(room.width, box.x + box.width) - edges.right,
    top: edges.top - Math.max(0, box.y),
    bottom: Math.min(room.height, box.y + box.height) - edges.bottom,
    // The lines that a strike throws off are held right there.
    words: sparesWords ? room.width / 2 + 10.01 - edges.beside : Infinity,
  };
}

export const extentOf = (values: readonly number[]) => ({
  from: values.reduce((a, b) => Math.min(a, b), Infinity),
  to: values.reduce((a, b) => Math.max(a, b), -Infinity),
});

/** For each style the first points of its pieces. A scene never changes them, so they are read once. */
const PIECES = new WeakMap<Uint16Array, Map<number, readonly number[]>>();
function piecesOf(pieces: Uint16Array, style: number): readonly number[] {
  let all = PIECES.get(pieces);
  if (!all) {
    // Where one layer of the scene goes over into the next, a few pieces of a cable are drawn in both.
    const once = new Map<number, Set<number>>();
    for (let i = 0; i < pieces.length; i += PIECE) {
      const its = once.get(pieces[i + 1]!) ?? new Set<number>();
      once.set(pieces[i + 1]!, its.add(pieces[i]!));
    }
    all = new Map([...once].map(([of, its]) => [of, [...its]]));
    PIECES.set(pieces, all);
  }
  return all.get(style) ?? [];
}

/** The points of one cable, from the thigh to the toes. */
export function pointsOf({ points, pieces }: Scene, style: number) {
  return piecesOf(pieces, style).map((piece) => {
    const at = (piece + 1) * POINT;
    return { x: points[at]!, y: points[at + 1]!, half: points[at + 2]!, along: points[at + 3]! };
  });
}
/** The cables of each leg, as they were laid. */
export const laidIn = (figure: Figure) => figure['limbs'].map(({ cables }) => cables);
/** The strong ones of a leg. */
export const strongIn = (cables: readonly Cable[]) =>
  cables.filter(({ spec }) => spec.kind === 'strong');
/** Where a point of a cable is now, counted from the first that can be seen. */
export const placeIn = ({ points }: Scene, { first }: Cable, i: number) => ({
  x: points[(first + i) * POINT]!,
  y: points[(first + i) * POINT + 1]!,
  half: points[(first + i) * POINT + 2]!,
});

/** The styles of the strong cables, and of the two that draw the outline: the front one and the one behind. */
export function strongOf({ styles }: Scene): number[] {
  const all = Array.from({ length: styles.length / STYLE }, (_, i) => i);
  return all.filter((i) => styles[i * STYLE] === CABLES.strong);
}
export const outlineOf = (scene: Scene) =>
  strongOf(scene)
    .sort((a, b) => scene.styles[b * STYLE + 1]! - scene.styles[a * STYLE + 1]!)
    .slice(0, 2)
    .sort((a, b) => pointsOf(scene, a)[0]!.x - pointsOf(scene, b)[0]!.x);

/** The grips of the toes, the big one of each foot first. A leg in front of another comes before that. */
export function toesOf({ points, styles, pieces }: Scene) {
  const toes = [];
  for (let i = pieces.length - PIECE; i >= 0; i -= PIECE)
    if (styles[pieces[i + 1]! * STYLE] === PARTS.grip) {
      const at = pieces[i]! * POINT;
      toes.push({ x: points[at]!, y: points[at + 1]!, half: points[at + 4]! });
    }
  return toes;
}

/** Whether a cable has a gap, as in a mix. */
export const isBroken = ({ styles }: Scene, style: number) =>
  styles[style * STYLE + 5] !== styles[style * STYLE + 6];

/** By how many degrees a line turns within 8 pixels at its sharpest place. */
export function sharpestOf(line: readonly { readonly x: number; readonly y: number }[]): number {
  /** The nearest point that is 4 pixels away, towards one end of the line. */
  const away = (from: number, by: 1 | -1) => {
    const here = line[from]!;
    let at = from + by;
    while (line[at] && Math.hypot(line[at]!.x - here.x, line[at]!.y - here.y) < 4) at += by;
    return line[at];
  };
  const turns = line.map((here, i) => {
    const [before, after] = [away(i, -1), away(i, 1)];
    if (!before || !after) return 0;
    const [x, y, u, v] = [here.x - before.x, here.y - before.y, after.x - here.x, after.y - here.y];
    const long = Math.max(8, Math.hypot(x, y) + Math.hypot(u, v));
    return (((Math.abs(Math.atan2(x * v - y * u, x * u + y * v)) * 180) / Math.PI) * 8) / long;
  });
  return extentOf(turns).to;
}

/** How far a point is from the middle of a line, against half the width of the line there. */
export function covered(
  { x, y }: { readonly x: number; readonly y: number },
  line: readonly { readonly x: number; readonly y: number; readonly half: number }[],
): number {
  let nearest = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [from, to] = [line[i - 1]!, line[i]!];
    const [downX, downY] = [to.x - from.x, to.y - from.y];
    const along = ((x - from.x) * downX + (y - from.y) * downY) / (downX ** 2 + downY ** 2 || 1);
    const share = Math.min(1, Math.max(0, along));
    const far = Math.hypot(x - from.x - share * downX, y - from.y - share * downY) / from.half;
    nearest = Math.min(nearest, far);
  }
  return nearest;
}

/**
 * Takes a figure at once to one movement, without a sound. No time passes, so nothing swings. A figure that has never
 * danced is then the same to the last bit as a new one there, so tests that only look at poses can share one. One that
 * has danced is not: what swung stays where it was, hundreds of pixels away. So it is refused.
 */
export function pose(figure: Figure, movement: Partial<Movement> = {}): Scene {
  if (figure['timeS'] > 0)
    throw new Error(
      'This figure has danced, so a pose of it is not that of a new one: take a new figure',
    );
  figure.move({ ...STILL, energy: 1, ...movement }, SILENCE, 0);
  return figure.scene;
}

/** A new figure that has gone at once to one movement. */
export function posed(
  room: (typeof ROOMS)[number],
  movement: Partial<Movement>,
  design: Design = ONE_LEG,
): Figure {
  const figure = new Figure(room, design);
  pose(figure, movement);
  return figure;
}

/** Lets a figure dance for so long, and looks at it after each picture. */
export function play(
  figure: Figure,
  ears: Strikes | null,
  seconds: number,
  look: (nowS: number) => void = () => {},
  { perSecond = 60, movementAt = (nowS: number) => danceAt(2 * nowS), fromS = 0 } = {},
): void {
  for (let i = 1; i <= Math.round(seconds * perSecond); i++) {
    const nowS = fromS + i / perSecond;
    if (ears) ears.nowS = nowS;
    figure.move(movementAt(nowS), ears ?? SILENCE, 1 / perSecond);
    look(nowS);
  }
}

/**
 * One dance that several tests look at, so that it is danced only once. Each test says beforehand what it looks at, and
 * asks for what it saw: the figure dances when the first of them asks. A look only takes notes, and the test judges them.
 */
export class SharedDance {
  readonly figure: Figure;
  private readonly dance: (figure: Figure, look: (nowS: number) => void) => void;
  private readonly looks: ((nowS: number) => void)[] = [];
  private isOver = false;
  /** What went wrong in it. Then no notes are whole, so every test that asks is told. */
  private failure: unknown;

  constructor(figure: Figure, dance: (figure: Figure, look: (nowS: number) => void) => void) {
    this.figure = figure;
    this.dance = dance;
  }

  /** `look` writes into `notes` after each picture. What comes back hands them over, after the whole dance. */
  watch<Notes>(notes: Notes, look: (notes: Notes, nowS: number) => void): () => Notes {
    if (this.isOver) throw new Error('The dance is over: say what to look at before any test asks');
    this.looks.push((nowS) => look(notes, nowS));
    return () => {
      if (!this.isOver) {
        this.isOver = true;
        try {
          this.dance(this.figure, (nowS) => {
            for (const each of this.looks) each(nowS);
          });
        } catch (error) {
          this.failure = error ?? new Error('The dance failed');
        }
      }
      if (this.failure) throw this.failure;
      return notes;
    };
  }
}
