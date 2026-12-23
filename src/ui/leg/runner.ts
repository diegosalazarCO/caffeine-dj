// In a mix the end of the new cable runs down the leg: a large plug, and before it a socket at the end of the old cable,
// which goes before the plug until the plug arrives in what always sits at the end of that cable.
import { partWay, smoothStep } from '../../core/lib/share.ts';
import type { Toe } from './body.ts';
import type { Handover } from './handover.ts';
import type { Cable } from './lay.ts';
import { POINT, REACHES } from './scene.ts';

/** Behind its point the plug has a soft sleeve of this length, in heights. The new cable comes in at its end. */
const SLEEVE = 0.75;
/** From its mouth on the socket is this long up to where the old cable comes out, in heights. */
const SOCKET = 1.45;
/** Between the tip of the plug and the mouth of the socket, in heights. */
const AIR = 1.1;
/** The cables go so far into both, in heights. */
const INTO = 0.3;
/** It grows out of nothing at the thigh over the first of these, and into its last size over the second, in heights. */
const [GROWS, SHRINKS] = [4, 6];
/** So far before its toe the plug begins to aim into that, and so far before it does so in full, in heights. */
const LINES_UP = { from: 6, by: 2 };
/** It aims so far ahead of the point of its toe, in heights. Its own tip is further ahead, and disappears in that of the toe. */
const AIMS = 2.5;
/** Both turn this far from their own cable towards each other, so that the eye sees that they belong together. */
const TURNS = 0.5;

export class Runner {
  readonly cable: Cable;
  /** Where the plug is, the way it points in (1 long), and how high it is, in pixels. 0 while it does not run. */
  x = 0;
  y = 0;
  wayX = 1;
  wayY = 0;
  high = 0;
  /** The same for the socket. Its point is its mouth. */
  socketX = 0;
  socketY = 0;
  socketWayX = 1;
  socketWayY = 0;
  socketHigh = 0;
  /** The break, from the end of the new cable to the beginning of the old one, in pixels along the resting cable. */
  from = 0;
  to = 0;
  /** How high it is when it arrives, so that it disappears in the plug that is there. */
  private readonly lands: number;
  /** A place on the cable: the last point before it, and how far it is on the way to the next. */
  private point = 0;
  private share = 0;
  /** The way that the cable goes there, 1 long. */
  private downX = 1;
  private downY = 0;

  constructor(cable: Cable, lands: number) {
    this.cable = cable;
    this.lands = lands;
  }

  /** Goes to where the cable is now. `toe` is the one that this cable goes into, if it does. */
  follow(points: Float32Array, handover: Handover, toe: Toe | null): void {
    const { cable } = this;
    const { id, long, plug } = cable;
    const head = handover.heads[id]!;
    this.high = this.socketHigh = this.from = this.to = 0;
    this.x = this.y = this.socketX = this.socketY = 0;
    if (!handover.runs(id) || head >= long) return;

    const last = partWay(this.lands, plug, smoothStep(0, SHRINKS * plug, long - head));
    const high = last * smoothStep(0, GROWS * plug, head);
    this.high = high;
    this.goTo(Math.max(0, head - SLEEVE * high));
    const fromX = this.read(points, 0);
    const fromY = this.read(points, 1);
    this.readWay(points);
    const { downX, downY } = this;
    this.from = this.along() + INTO * high;

    this.walk(points, (SLEEVE + REACHES.jack + AIR + SOCKET) * high);
    const toX = this.read(points, 0);
    const toY = this.read(points, 1);
    this.readWay(points);
    // Before the end of the cable there is no more room for the socket, and what is left of the cable goes with it.
    const room = smoothStep(0, 2 * plug, long - this.along());
    this.socketHigh = high * room;
    this.to = partWay(long + high, this.along() - INTO * high, room);

    // Both look at each other. In the end the plug aims into its toe, or its tip would stick out beside that.
    const aim = oneLong(toX - fromX, toY - fromY);
    [this.wayX, this.wayY] = between(downX, downY, aim, TURNS);
    if (toe) {
      const lands = 1 - smoothStep(LINES_UP.by * high, LINES_UP.from * high, long - head);
      const [aheadX, aheadY] = oneLong(toe.alongX, toe.alongY);
      const into = oneLong(
        toe.x + aheadX * AIMS * high - fromX,
        toe.y + aheadY * AIMS * high - fromY,
      );
      [this.wayX, this.wayY] = between(this.wayX, this.wayY, into, lands);
    }
    this.x = fromX + this.wayX * SLEEVE * high;
    this.y = fromY + this.wayY * SLEEVE * high;
    [this.socketWayX, this.socketWayY] = between(this.downX, this.downY, aim, TURNS);
    this.socketX = toX - this.socketWayX * SOCKET * this.socketHigh;
    this.socketY = toY - this.socketWayY * SOCKET * this.socketHigh;
  }

  /** How far a place is from the plug and its socket, in pixels, and less than 0 inside of them. */
  distanceTo(x: number, y: number): number {
    const { high, wayX, wayY } = this;
    if (high === 0) return Infinity;
    const long = (REACHES.jack + AIR + SOCKET) * high;
    const along = Math.min(long, Math.max(0, (x - this.x) * wayX + (y - this.y) * wayY));
    return Math.hypot(x - this.x - along * wayX, y - this.y - along * wayY) - high / 2;
  }

  private goTo(far: number): void {
    const { along } = this.cable;
    let point = 0;
    while (point < along.length - 2 && along[point + 1]! <= far) point++;
    this.point = point;
    this.share = (far - along[point]!) / (along[point + 1]! - along[point]! || 1);
  }

  /** So many pixels on, as the cable lies now. A cable that is seen from its end is shorter than at rest. */
  private walk(points: Float32Array, pixels: number): void {
    const { first, along } = this.cable;
    let left = pixels;
    for (; ; this.point++, this.share = 0) {
      const at = (first + this.point) * POINT;
      const long = Math.hypot(
        points[at + POINT]! - points[at]!,
        points[at + POINT + 1]! - points[at + 1]!,
      );
      const ahead = (1 - this.share) * long;
      if (left <= ahead) {
        this.share += left / (long || 1);
        return;
      }
      left -= ahead;
      if (this.point >= along.length - 2) {
        this.share = 1;
        return;
      }
    }
  }

  private readWay(points: Float32Array): void {
    const at = (this.cable.first + this.point) * POINT;
    const x = points[at + POINT]! - points[at]!;
    const y = points[at + POINT + 1]! - points[at + 1]!;
    [this.downX, this.downY] = oneLong(x, y);
  }

  private along(): number {
    const { along } = this.cable;
    return partWay(along[this.point]!, along[this.point + 1]!, this.share);
  }

  private read(points: Float32Array, which: 0 | 1): number {
    const at = (this.cable.first + this.point) * POINT + which;
    return partWay(points[at]!, points[at + POINT]!, this.share);
  }
}

function oneLong(x: number, y: number): [number, number] {
  const long = Math.hypot(x, y) || 1;
  return [x / long, y / long];
}

/** The way that is so far on the turn from one to the other. */
const between = (x: number, y: number, to: readonly [number, number], turned: number) =>
  oneLong(partWay(x, to[0], turned), partWay(y, to[1], turned));
