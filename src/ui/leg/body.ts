// The body of the leg: a volume in centimetres, seen by a camera, so that it can bend, tap and turn. Everything a
// cable needs to lie on its skin is worked out anew for each picture, in arrays that are made only once.
import type { Point } from '../lib/pad.ts';
import { FULL_TURN } from './dance.ts';
import {
  BALL,
  CUT,
  LAST,
  poseInto,
  RAD,
  REACH,
  ROWS,
  SHIN_LONG,
  SLICES,
  THIGH_LONG,
  TOES,
  WEIGHTS,
} from './shape.ts';

/** How the joints stand, in degrees. */
export interface Pose {
  /** 0 is a straight leg, 90 a leg that sits. */
  readonly knee: number;
  /** 0 is a foot flat on the floor, 70 a dancer's. */
  readonly ankle: number;
  /** How far the toes bend back up. */
  readonly toes: number;
}

/** How the leg stands in a room, and where. */
export interface Stand extends Point {
  /** Pixels for a centimetre. */
  readonly scale: number;
  readonly pose: Pose;
  /** The whole picture, turned with the clock, in degrees. */
  readonly lean: number;
}

/** What moves the body at one moment. */
export interface Bend {
  /** Around its own line, in degrees. */
  turn: number;
  /** How far the toes are off the floor for a tap, from 0 to 1. */
  lift: number;
  /** How far the hip has given way, in centimetres. */
  give: number;
  /** How far each toe is bent up besides, in degrees. The big one first. */
  readonly keys: Float64Array;
}

/** The ball of the foot when the leg stands still. The leg turns around the line from here to its hip. */
const PIVOT = { x: 9, y: -59.5 };
/** From where the leg is seen, in degrees: `turn` from the side, `tilt` from above. */
const CAMERA = { turn: 26, tilt: 33 };
/** How far the toes come up for a tap, in degrees, and what part of that the toes bend by themselves. */
const [TAP, TOES_TAP] = [19, 0.4];
/** Where a toe is, in pixels. */
export interface Toe {
  /** The back end of its grip. */
  x: number;
  y: number;
  /** One centimetre along it, and one across it. */
  alongX: number;
  alongY: number;
  acrossX: number;
  acrossY: number;
}

const eachRow = () => new Float64Array(ROWS);

export class Body {
  /** For each row, in pixels: the middle of the leg, the way to its front and the way to its inner side. */
  readonly middleX = eachRow();
  readonly middleY = eachRow();
  readonly frontX = eachRow();
  readonly frontY = eachRow();
  readonly sideX = eachRow();
  readonly sideY = eachRow();
  /** The angle at which the skin turns away from the eye. 0 is the front, a quarter turn the inner side. */
  readonly frontEdge = eachRow();
  readonly backEdge = eachRow();
  /** One centimetre, and how far a wave may push, as shares of the thickness there. */
  readonly centimetre = eachRow();
  readonly reach = eachRow();
  readonly toes: readonly Toe[] = TOES.map(() => ({
    ...{ x: 0, y: 0, alongX: 0, alongY: 0, acrossX: 0, acrossY: 0 },
  }));
  readonly stand: Stand;
  private readonly cuts = new Float64Array(SLICES.length * CUT);
  /** What a centimetre forward, up and to the inner side is on the picture: x of each, then y of each. */
  private readonly camera = new Float64Array(6);

  constructor(stand: Stand) {
    this.stand = stand;
  }

  bend({ turn, lift, give, keys }: Bend): void {
    const { pose } = this.stand;
    const ankle = pose.ankle - TAP * lift;
    this.look(turn);
    poseInto(this.cuts, pose.knee, ankle, give);
    this.layRows();
    this.findEdge(this.frontEdge, 1);
    this.findEdge(this.backEdge, -1);
    this.toes.forEach((toe, i) => {
      this.placeToe(toe, i, ankle, pose.toes + TOES_TAP * TAP * lift + keys[i]!);
    });
  }

  /** The camera is the same for every point, so six numbers are enough. The toes point to the left. */
  private look(turn: number): void {
    const { scale, lean, pose } = this.stand;
    const sin = (degrees: number) => Math.sin(degrees * RAD);
    const cos = (degrees: number) => Math.cos(degrees * RAD);
    const hipX = -THIGH_LONG * sin(pose.knee) - PIVOT.x;
    const hipY = THIGH_LONG * cos(pose.knee) - PIVOT.y;
    const long = Math.hypot(hipX, hipY);
    const [axisX, axisY] = [hipX / long, hipY / long];
    for (let way = 0; way < 3; way++) {
      const [forward, up, inward] = [Number(way === 0), Number(way === 1), Number(way === 2)];
      const along = forward * axisX + up * axisY;
      const off = forward * axisY - up * axisX;
      const aside = off * cos(turn) - inward * sin(turn);
      const side = off * sin(turn) + inward * cos(turn);
      const ahead = along * axisX + aside * axisY;
      const x = side * sin(CAMERA.turn) - ahead * cos(CAMERA.turn);
      const near = ahead * sin(CAMERA.turn) + side * cos(CAMERA.turn);
      const y = near * sin(CAMERA.tilt) - (along * axisY - aside * axisX) * cos(CAMERA.tilt);
      this.camera[way] = scale * (x * cos(lean) - y * sin(lean));
      this.camera[way + 3] = scale * (x * sin(lean) + y * cos(lean));
    }
  }

  private layRows(): void {
    const { cuts, stand } = this;
    const [ax, bx, cx, ay, by, cy] = this.camera as unknown as readonly number[];
    for (let row = 0; row < ROWS; row++) {
      let frontX = 0;
      let frontY = 0;
      let backX = 0;
      let backY = 0;
      let half = 0;
      for (let i = 0; i <= LAST; i++) {
        const weight = WEIGHTS[row * SLICES.length + i]!;
        if (weight === 0) continue;
        frontX += weight * cuts[i * CUT]!;
        frontY += weight * cuts[i * CUT + 1]!;
        backX += weight * cuts[i * CUT + 2]!;
        backY += weight * cuts[i * CUT + 3]!;
        half += weight * cuts[i * CUT + 4]!;
      }
      const middleX = (frontX + backX) / 2 - PIVOT.x;
      const middleY = (frontY + backY) / 2 - PIVOT.y;
      const deepX = (frontX - backX) / 2;
      const deepY = (frontY - backY) / 2;
      this.middleX[row] = stand.x + ax! * middleX + bx! * middleY;
      this.middleY[row] = stand.y + ay! * middleX + by! * middleY;
      this.frontX[row] = ax! * deepX + bx! * deepY;
      this.frontY[row] = ay! * deepX + by! * deepY;
      this.sideX[row] = cx! * half;
      this.sideY[row] = cy! * half;
      this.centimetre[row] = 2 / (Math.hypot(deepX, deepY) + half);
      this.reach[row] = REACH[row]! * this.centimetre[row]!;
    }
  }

  /** For every row the angle at which the skin turns away from the eye: at the front 1, at the back -1. */
  private findEdge(edge: Float64Array, which: 1 | -1): void {
    const { middleX, middleY, frontX, frontY, sideX, sideY } = this;
    let before = which === 1 ? 0 : Math.PI;
    for (let row = 0; row < ROWS; row++) {
      const a = Math.max(0, row - 1);
      const b = Math.min(ROWS - 1, row + 1);
      const mx = middleX[b]! - middleX[a]!;
      const my = middleY[b]! - middleY[a]!;
      const fx = frontX[b]! - frontX[a]!;
      const fy = frontY[b]! - frontY[a]!;
      const sx = sideX[b]! - sideX[a]!;
      const sy = sideY[b]! - sideY[a]!;
      let angle = before;
      // The skin runs a little differently at each angle, so look again from the angle that was found.
      for (let look = 0; look < 3; look++) {
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        let x = mx + fx * cos + sx * sin;
        let y = my + fy * cos + sy * sin;
        // In the hollow of the knee the skin can fold back on itself.
        if (x * mx + y * my <= 0) {
          x = mx;
          y = my;
        }
        const toSide = which * (x * sideY[row]! - y * sideX[row]!);
        const toFront = which * (x * frontY[row]! - y * frontX[row]!);
        angle = Math.atan2(toSide, toFront);
        angle += FULL_TURN * Math.round((before - angle) / FULL_TURN);
      }
      before = angle;
      edge[row] = angle;
    }
  }

  private placeToe(toe: Toe, i: number, ankle: number, bent: number): void {
    const { stand, camera } = this;
    const { ahead, inward, above, out } = TOES[i]!;
    const [sin, cos] = [Math.sin(-ankle * RAD), Math.cos(-ankle * RAD)];
    // The floor under the toes.
    const [floorX, floorY] = [Math.cos((bent - ankle) * RAD), Math.sin((bent - ankle) * RAD)];
    const forward = BALL.x * cos - BALL.y * sin + floorX * ahead - floorY * above - PIVOT.x;
    const up = BALL.x * sin + BALL.y * cos - SHIN_LONG + floorY * ahead + floorX * above - PIVOT.y;
    const [forth, aside] = [Math.cos(out * RAD), Math.sin(out * RAD)];
    const seen = (from: 0 | 3, x: number, y: number, z: number) =>
      camera[from]! * x + camera[from + 1]! * y + camera[from + 2]! * z;
    toe.x = stand.x + seen(0, forward, up, inward);
    toe.y = stand.y + seen(3, forward, up, inward);
    toe.alongX = seen(0, floorX * forth, floorY * forth, aside);
    toe.alongY = seen(3, floorX * forth, floorY * forth, aside);
    toe.acrossX = camera[2]!;
    toe.acrossY = camera[5]!;
  }
}

/** A place on the skin in a row, at an angle around the leg from its front. `depth` is 1 on the skin and 0 in the middle. */
export function skinAt(
  body: Body,
  row: number,
  angle: number,
  depth = 1,
): readonly [x: number, y: number] {
  const [toFront, toSide] = [depth * Math.cos(angle), depth * Math.sin(angle)];
  return [
    body.middleX[row]! + body.frontX[row]! * toFront + body.sideX[row]! * toSide,
    body.middleY[row]! + body.frontY[row]! * toFront + body.sideY[row]! * toSide,
  ];
}
