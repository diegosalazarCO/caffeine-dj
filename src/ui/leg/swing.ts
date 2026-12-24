// What swings and comes to rest again: springs in the body, and cables that hang from it with a plug as a weight.
// All of it is counted in short steps of time, so that it is the same on slow and on fast screens.
import { FULL_TURN } from './dance.ts';

/** No step is longer than this. */
export const STEP_S = 1 / 120;
/**
 * In how many steps a time is worked out. The little bit is for times that are not quite whole.
 *
 * A chain sags a little further in longer steps. No screen takes exactly the same time for each picture, so with a new
 * length each time a cable would tremble for ever. So once nothing plays any more (`energy` is 0), each step is
 * `STEP_S` long, and there are as many as come nearest.
 */
export const stepsIn = (dtS: number, energy = 1) =>
  Math.max(1, energy > 0 ? Math.ceil(dtS / STEP_S - 1e-6) : Math.round(dtS / STEP_S));

/** Something that is pushed, and swings back. */
export class Spring {
  at = 0;
  private speed = 0;
  private readonly stiff: number;
  private readonly calm: number;

  /** `hz` is how often it swings in a second. With a `damping` of 1 it comes back without a swing. */
  constructor(hz: number, damping: number) {
    this.stiff = (FULL_TURN * hz) ** 2;
    this.calm = 2 * damping * FULL_TURN * hz;
  }

  /** `aim` is where a push that lasts would hold it. */
  step(aim: number, dtS: number): void {
    this.speed += dtS * (this.stiff * (aim - this.at) - this.calm * this.speed);
    this.at += dtS * this.speed;
  }

  /** A blow, which makes it faster at once. */
  push(speed: number): void {
    this.speed += speed;
  }

  /** `near` is a distance too small to be seen. */
  isStill(near: number): boolean {
    return Math.abs(this.at) < near && Math.abs(this.speed) < 10 * near;
  }
}

/** Where a cable hangs from, and what acts on it. In pixels and seconds. */
export interface Pull {
  x: number;
  y: number;
  /** The way in which it leaves the leg, 1 long. */
  outX: number;
  outY: number;
  /** Away from the leg, 1 long, and how strongly it is pushed there. */
  awayX: number;
  awayY: number;
  push: number;
  gravity: number;
  /** What part of its speed it loses in a second. */
  damping: number;
}

/** A cable is a chain of so many points. */
export const NODES = 9;
/** How often in each step the chain is made as long as it should be again. */
const ROUNDS = 6;
/** How much of its way out of the leg a cable keeps, as it is stiff. */
const STIFF = 0.35;
/** The plug is so much heavier that it moves by only this part of a correction. */
const PLUG_GIVES = 0.2;
/** On which side of its leg a cable hangs, as the eye sees it: 1 is the right one. */
export type Side = 1 | -1;
/**
 * It swings freely between these two: towards the leg, or it would hang behind it, and away from it, or it would lose
 * its weight. As shares of its length, and how hard it is held there, in weights.
 */
const [INWARD, OUTWARD, HOLDS] = [0.04, 0.6, 10];
/** Two links are never folded to less than this, or the cable would have a corner. */
const UNFOLDED = 1.86;

/** A cable that hangs from the leg. */
export class Pendulum {
  readonly x = new Float64Array(NODES);
  readonly y = new Float64Array(NODES);
  /** How long it is now against its length at rest. Only a coiled cord changes it. */
  stretch = 1;
  /** Of its fastest point, in pixels a second. */
  speed = 0;
  private readonly speedX = new Float64Array(NODES);
  private readonly speedY = new Float64Array(NODES);
  private readonly link: number;
  private readonly side: Side;

  constructor(long: number, side: Side = 1) {
    this.link = long / (NODES - 1);
    this.side = side;
  }

  /** Straight down from where it is held. */
  drop({ x, y }: Pick<Pull, 'x' | 'y'>): void {
    for (let n = 0; n < NODES; n++) {
      this.x[n] = x;
      this.y[n] = y + n * this.link;
      this.speedX[n] = 0;
      this.speedY[n] = 0;
    }
  }

  step(pull: Pull, dtS: number): void {
    const { x, y, speedX, speedY } = this;
    const link = this.link * this.stretch;
    const keeps = Math.exp(-pull.damping * dtS);
    const beforeX = this.beforeX;
    const beforeY = this.beforeY;
    beforeX.set(x);
    beforeY.set(y);
    const lean = (this.side * (x[NODES - 1]! - x[0]!)) / (link * (NODES - 1));
    const over = this.side * (Math.max(0, -INWARD - lean) - Math.max(0, lean - OUTWARD));
    for (let n = 1; n < NODES; n++) {
      const share = n / (NODES - 1);
      const push = pull.push * share;
      const held = HOLDS * pull.gravity * over * share;
      speedX[n] = speedX[n]! * keeps + (push * pull.awayX + held) * dtS;
      speedY[n] = speedY[n]! * keeps + (push * pull.awayY + pull.gravity) * dtS;
      x[n] = x[n]! + speedX[n]! * dtS;
      y[n] = y[n]! + speedY[n]! * dtS;
    }
    x[0] = pull.x;
    y[0] = pull.y;
    x[1] = x[1]! + (pull.x + pull.outX * link - x[1]!) * STIFF;
    y[1] = y[1]! + (pull.y + pull.outY * link - y[1]!) * STIFF;
    for (let round = 0; round < ROUNDS; round++) {
      this.keepLinks(link);
      this.unfold(UNFOLDED * link);
    }
    this.speed = 0;
    for (let n = 1; n < NODES; n++) {
      speedX[n] = (x[n]! - beforeX[n]!) / dtS;
      speedY[n] = (y[n]! - beforeY[n]!) / dtS;
      this.speed = Math.max(this.speed, Math.abs(speedX[n]!), Math.abs(speedY[n]!));
    }
  }
  private readonly beforeX = new Float64Array(NODES);
  private readonly beforeY = new Float64Array(NODES);

  private keepLinks(link: number): void {
    const { x, y } = this;
    for (let n = 1; n < NODES; n++) {
      const dx = x[n]! - x[n - 1]!;
      const dy = y[n]! - y[n - 1]!;
      const off = 1 - link / (Math.hypot(dx, dy) || 1);
      // The leg does not move for it.
      const mine = n === 1 ? 1 : n === NODES - 1 ? PLUG_GIVES : 0.5;
      x[n] = x[n]! - dx * off * mine;
      y[n] = y[n]! - dy * off * mine;
      if (n === 1) continue;
      x[n - 1] = x[n - 1]! + dx * off * (1 - mine);
      y[n - 1] = y[n - 1]! + dy * off * (1 - mine);
    }
  }

  private unfold(least: number): void {
    const { x, y } = this;
    for (let n = 2; n < NODES; n++) {
      const dx = x[n]! - x[n - 2]!;
      const dy = y[n]! - y[n - 2]!;
      const long = Math.hypot(dx, dy) || 1;
      if (long >= least) continue;
      const off = (0.25 * (long - least)) / long;
      x[n] = x[n]! - dx * off;
      y[n] = y[n]! - dy * off;
    }
  }
}
