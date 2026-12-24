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

/** Everything that is drawn of a scene, also where the skin of a leg in front hides it. */
export function marksOf({ box, points, styles, pieces }: Scene): Mark[] {
  const marks: Mark[] = [];
  const add = (x: number, y: number, half: number, style: number) => {
    if (half > 0) marks.push({ x: x + box.x, y: y + box.y, half, style });
  };
  for (let piece = 0; piece < pieces.length; piece += PIECE) {
    const [first, style] = [pieces[piece]!, pieces[piece + 1]!];
    const [kind, from, to] = [0, 5, 6].map((k) => styles[style * STYLE + k]!) as [
      number,
      number,
      number,
    ];
    if (kind === SKIN) continue;
    const at = (point: number, k: number) => points[(first + point) * POINT + k]!;
    if (kind < PARTS.jack) {
      for (const point of [1, 2])
        if (at(point, 3) <= from || at(point, 3) >= to)
          add(at(point, 0), at(point, 1), at(point, 2), style);
      continue;
    }
    const name = (Object.keys(PARTS) as (keyof typeof PARTS)[]).find(
      (part) => PARTS[part] === kind,
    )!;
    const [half, look] = [at(1, 0), at(1, 1)];
    const reach = 2 * half * look * REACHES[name];
    const around = ['bead', 'ring', 'knob', 'cuff'].includes(name);
    for (const share of around ? [-1, 0, 1] : [0, 0.4, 1]) {
      // The metal at the end of a plug is thinner than its grip.
      const wide = around || share < 1 ? half : 0.5 * half;
      const far = share * Math.max(0, reach - wide);
      add(at(0, 0) + at(0, 2) * far, at(0, 1) + at(0, 3) * far, wide, style);
    }
  }
  return marks;
}

export const extentOf = (values: readonly number[]) => ({
  from: values.reduce((a, b) => Math.min(a, b), Infinity),
  to: values.reduce((a, b) => Math.max(a, b), -Infinity),
});

/** The points of one cable, from the thigh to the toes. */
export function pointsOf({ points, pieces }: Scene, style: number) {
  const of = [];
  // Where one layer of the scene goes over into the next, a few pieces of a cable are drawn in both.
  const its = new Set<number>();
  for (let i = 0; i < pieces.length; i += PIECE) if (pieces[i + 1] === style) its.add(pieces[i]!);
  for (const piece of its) {
    const at = (piece + 1) * POINT;
    of.push({ x: points[at]!, y: points[at + 1]!, half: points[at + 2]!, along: points[at + 3]! });
  }
  return of;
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
  const shares = line.slice(1).map((to, i) => {
    const from = line[i]!;
    const [downX, downY] = [to.x - from.x, to.y - from.y];
    const along = ((x - from.x) * downX + (y - from.y) * downY) / (downX ** 2 + downY ** 2 || 1);
    const share = Math.min(1, Math.max(0, along));
    return Math.hypot(x - from.x - share * downX, y - from.y - share * downY) / from.half;
  });
  return extentOf(shares).from;
}

/** A figure that has gone at once to one movement, without a sound. */
export function posed(
  room: (typeof ROOMS)[number],
  movement: Partial<Movement>,
  design: Design = ONE_LEG,
): Figure {
  const figure = new Figure(room, design);
  figure.move({ ...STILL, energy: 1, ...movement }, SILENCE, 0);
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
