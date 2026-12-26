// The cables that leave the leg and hang from it, each with a plug as a weight that the kick throws.
import { partWay, smoothStep } from '../../core/lib/share.ts';
import type { Size } from '../lib/pad.ts';
import { bowsOf, type Bow } from './bows.ts';
import { keysOf, type Spec } from './cables.ts';
import type { Steps } from './design.ts';
import { finenessOf, type Cable } from './lay.ts';
import { POINT, REACHES } from './scene.ts';
import { PLACES, rowAt } from './shape.ts';
import { skinAt, type Skin } from './skin.ts';
import { RUN_S, slowerOf, type Ears, type Sounds } from './sounds.ts';
import { WORDS } from './stand.ts';
import { NODES, Pendulum, Spring, STEP_S, stepsIn, type Pull, type Side } from './swing.ts';

/** In centimetres a second a second: a little less than on earth, so that they swing in time with music. */
const GRAVITY = 760;
/** How hard the kick throws them on a Mac, and how hard they are always held off the leg, as shares of their weight. */
const [THROWN, HELD_OFF] = [0.9, 0.1];
/** On a phone they are shorter, and would fly up with the same throw. Pixels for a centimetre on a phone and a Mac. */
const [THROWN_ON_PHONE, PHONE, MAC] = [0.6, 7, 9];
/** What part of their speed they lose in a second while music plays, and when they come to rest. */
const [SWINGS_ON, SETTLES] = [1.7, 10];
/** A chain is still when nothing in it is faster than this, in pixels a second. */
const STILL = 3;
/** Shorter than this, in centimetres, none is worth its place. */
const SHORTEST = 6;
/** A cable leaves the leg straight away from it, and so much down. */
const SAGS = 0.5;
/** A wave may move the place where a cable leaves the leg by so much, in centimetres. */
const MOVES = 2.2;
/** Between a plug and the edge of the room or the words, in pixels. */
const MARGIN = 4;
/** Heights of the plugs, in pixels on a Mac. */
const PLUG_HIGH = { jack: 5.6, usb: 9.6, pins: 6.6, bead: 9, fray: 5, knob: 28, cuff: 9 };
/** No plug is smaller than this, in pixels. */
const LEAST_PLUG = 3.6;
type Sits = keyof typeof PLUG_HIGH;
export const isPlug = (part: string): part is Sits => part in PLUG_HIGH;
/** `size` is how much larger this one is than others of its kind. */
export const plugHigh = (plug: Sits, scale: number, size = 1) =>
  Math.max(LEAST_PLUG, PLUG_HIGH[plug] * finenessOf(scale) * size);

/** The kick stretches a coil by up to this part of its length. It swings back so often in a second. */
const [STRETCH, STRETCH_HZ, STRETCH_CALM] = [0.22, 1.8, 0.35];

/** The way across a leg goes from the left to the right, as the eye sees it. */
const sideOf = (across: number): Side => (across > 50 ? 1 : -1);

/**
 * How long each cable may hang in this room, in pixels, so that it stays in it and out of the corner with the words
 * however it swings: 0 if there is no room. The body is left as it was asked last.
 */
export function roomFor(
  spec: Spec,
  body: Skin,
  furthest: Steps['furthest'],
  room: Size & { readonly handle: number },
  sparesWords: boolean,
): number {
  const { scale } = body.stand;
  const [place, across] = keysOf(spec.way).at(-1)!;
  const row = rowAt(place / 100);
  const edge = sideOf(across) === 1 ? body.backEdge : body.frontEdge;
  const plug = REACHES.usb * plugHigh('usb', scale, spec.size) + MARGIN + MOVES * scale;
  let long = spec.hangs! * scale;
  const keys = new Float64Array(body.toes.length);
  for (const bent of furthest) {
    body.bend({ ...bent, keys });
    const [x, y] = skinAt(body, row, edge[row]!);
    long = Math.min(long, x - plug, room.width - x - plug, room.height - y - plug);
    const mayReachWords =
      sparesWords && x + long + plug > room.width / 2 && y < room.handle + WORDS.to;
    if (mayReachWords) long = Math.min(long, room.handle + MARGIN - y - plug);
  }
  return long < SHORTEST * scale ? 0 : long;
}

/**
 * A shorter time waits for the next picture. After Play the first one may come within a tenth of a millisecond, and
 * whatever moves a cable by a pixel in so short a time throws it across the page.
 */
const SHORTEST_S = 0.002;

export class Hanging {
  readonly cable: Cable;
  private readonly body: Skin;
  private readonly points: Float32Array;
  private readonly bows: readonly Bow[];
  private readonly chain: Pendulum;
  private readonly coil = new Spring(STRETCH_HZ, STRETCH_CALM);
  private readonly row: number;
  private readonly pull: Pull;
  private readonly throws: number;
  private waitedS = 0;

  constructor(cable: Cable, long: number, body: Skin, points: Float32Array) {
    this.cable = cable;
    this.body = body;
    this.points = points;
    this.bows = bowsOf(cable.spec, long, body.stand.scale);
    this.chain = new Pendulum(long, sideOf(keysOf(cable.spec.way).at(-1)![1]));
    this.throws = THROWN * partWay(THROWN_ON_PHONE, 1, smoothStep(PHONE, MAC, body.stand.scale));
    this.row = cable.rows.at(-1)!;
    this.pull = {
      ...{ x: 0, y: 0, outX: 0, outY: 1, awayX: 0, awayY: 0, push: 0 },
      ...{ gravity: GRAVITY * body.stand.scale, damping: SETTLES },
    };
  }

  get isStill(): boolean {
    return this.chain.speed < STILL && this.coil.isStill(0.002);
  }

  /** Lets it hang until it no longer swings. Its cable must have been placed on the leg. */
  settle(): void {
    this.findPin();
    this.chain.drop(this.pull);
    for (let i = 0; i < 400; i++) this.chain.step(this.pull, STEP_S);
    this.write();
  }

  /** Swings on for `dtS`, after its cable has been placed on the leg. */
  move(sounds: Sounds, ears: Ears, crossed: number, energy: number, dtS: number): void {
    this.waitedS += dtS;
    if (this.waitedS < SHORTEST_S) return this.write();
    const passedS = this.waitedS;
    this.waitedS = 0;
    const { pull, chain, coil } = this;
    const { x: fromX, y: fromY } = pull;
    this.findPin();
    const { x: toX, y: toY } = pull;
    pull.damping = partWay(SETTLES, SWINGS_ON, energy);
    const loud = partWay(sounds.live.loud[this.row]!, sounds.next.loud[this.row]!, crossed);
    const steps = stepsIn(passedS, energy);
    const stepS = energy > 0 ? passedS / steps : STEP_S;
    for (let i = 1; i <= steps; i++) {
      const agoS = (passedS * (1 - i / steps)) / slowerOf(ears);
      const kick = loud * sounds.level(ears, 0, RUN_S * PLACES[this.row]! + agoS, crossed);
      pull.push = (HELD_OFF + this.throws * kick) * pull.gravity;
      pull.x = partWay(fromX, toX, i / steps);
      pull.y = partWay(fromY, toY, i / steps);
      if (this.cable.spec.coiled) {
        coil.step(STRETCH * kick, stepS);
        chain.stretch = 1 + Math.min(STRETCH, Math.max(-STRETCH, coil.at));
      }
      chain.step(pull, stepS);
    }
    this.write();
  }

  /** Where it leaves the leg now, and in which way. */
  private findPin(): void {
    const { pull, points, cable, body, row } = this;
    const at = (cable.first + cable.rows.length - 1) * POINT;
    pull.x = points[at]!;
    pull.y = points[at + 1]!;
    const awayX = pull.x - body.middleX[row]!;
    const awayY = pull.y - body.middleY[row]!;
    const away = Math.hypot(awayX, awayY) || 1;
    pull.awayX = awayX / away;
    pull.awayY = awayY / away;
    const out = Math.hypot(pull.awayX, pull.awayY + SAGS) || 1;
    pull.outX = pull.awayX / out;
    pull.outY = (pull.awayY + SAGS) / out;
  }

  private write(): void {
    const { points, cable, bows, chain } = this;
    const start = cable.first + cable.rows.length;
    const half = points[(start - 1) * POINT + 2]!;
    for (let i = 0; i < bows.length; i++) {
      const { down, beside, along } = bows[i]!;
      const place = down * (NODES - 1);
      const n = Math.min(NODES - 2, Math.floor(place));
      const share = place - n;
      const at = (start + i) * POINT;
      let x = curveAt(chain.x, n, share);
      let y = curveAt(chain.y, n, share);
      if (beside || along) {
        const wayX = curveAt(chain.x, n, share + 0.05) - x;
        const wayY = curveAt(chain.y, n, share + 0.05) - y;
        const way = Math.hypot(wayX, wayY) || 1;
        x += (wayX * along + wayY * beside) / way;
        y += (wayY * along - wayX * beside) / way;
      }
      points[at] = x;
      points[at + 1] = y;
      points[at + 2] = half;
      points[at + 3] = cable.along[cable.rows.length + i]!;
    }
  }
}

/** A smooth way through all points of a chain (Catmull-Rom), after point `n`. */
function curveAt(list: Float64Array, n: number, t: number): number {
  const b = list[n]!;
  const c = list[n + 1]!;
  const a = n > 0 ? list[n - 1]! : 2 * b - c;
  const d = n + 2 < NODES ? list[n + 2]! : 2 * c - b;
  const bend = 2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a);
  return b + (t * (c - a + t * bend)) / 2;
}
