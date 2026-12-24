// The body of the leg: a volume in centimetres, seen by a camera, so that it can bend, tap and turn. Everything a
// cable needs to lie on its skin is worked out anew for each picture, in arrays that are made only once.
import type { Point } from '../lib/pad.ts';
import { smoothStep } from '../../core/lib/share.ts';
import { FULL_TURN } from './dance.ts';
import {
  ANKLE,
  BALL,
  CUT,
  PLACES,
  KNEE,
  poseInto,
  RAD,
  ROWS,
  SHIN_LONG,
  STANDING,
  THIGH_LONG,
  TOES,
  type Joints,
  type Shape,
} from './shape.ts';
import { Skin, type Bend, type Place, type Toe } from './skin.ts';

/** How the joints stand, in degrees. */
export interface Pose extends Joints {
  /** How far the toes bend back up. */
  readonly toes: number;
}

/** What a centimetre forward, up and to the inner side is on the picture, in centimetres: x of each, then y of each. */
export type View = readonly [number, number, number, number, number, number];

/** How the leg stands in a room, and where. */
export interface Stand extends Place {
  readonly pose: Pose;
  /** The whole picture, turned with the clock, in degrees. */
  readonly lean: number;
  /** A leg that sits is always seen from the same side, and stands at its knee. Without it a leg stands on its foot and turns. */
  readonly view?: View;
}

/** The ball of the foot when the leg stands still. The leg turns around the line from here to its hip. */
const PIVOT = { x: 9, y: -59.5 };
const AT_KNEE = { x: 0, y: 0 };
/** From where the leg is seen, in degrees: `turn` from the side, `tilt` from above. */
const CAMERA = { turn: 26, tilt: 33 };
/** How far the toes come up for a tap, in degrees, and what part of that the toes bend by themselves. */
const [TAP, TOES_TAP] = [19, 0.4];
/** What part of a bent ankle the toes take on, and where the foot begins to swing with it and does so in full. */
const TOES_FLEX = 0.35;
const FOOT_SWINGS = PLACES.map((s) => smoothStep(ANKLE - 0.05, ANKLE + 0.03, s));
/** The same for a lower leg that swings at its knee. */
const SHIN_SWAYS = PLACES.map((s) => smoothStep(KNEE, KNEE + 0.1, s));
/** All toes go with the foot. */
const ALL_TOES = TOES.map(() => 1);

export class Body extends Skin {
  readonly stand: Stand;
  readonly shape: Shape;
  private readonly pivot: Point;
  private readonly cuts: Float64Array;
  /** What a centimetre forward, up and to the inner side is on the picture: x of each, then y of each. */
  private readonly camera = new Float64Array(6);

  constructor(stand: Stand, shape: Shape = STANDING) {
    super(shape);
    this.stand = stand;
    this.shape = shape;
    this.pivot = stand.view ? AT_KNEE : PIVOT;
    this.cuts = new Float64Array(shape.slices.length * CUT);
  }

  bend({ turn, lift, give, keys, flex = 0, swing = 0, sway = 0 }: Bend): void {
    const { pose } = this.stand;
    const ankle = pose.ankle - TAP * lift - flex;
    this.look(turn);
    poseInto(this.cuts, this.shape.slices, { ...pose, ankle }, give);
    this.layRows();
    const toes = pose.toes + TOES_TAP * TAP * lift + TOES_FLEX * flex;
    this.toes.forEach((toe, i) => this.placeToe(toe, i, ankle, toes + keys[i]!));
    if (swing !== 0) this.swing(this.ankle, swing, FOOT_SWINGS, ALL_TOES);
    if (sway !== 0) this.swing(this.stand, sway, SHIN_SWAYS, ALL_TOES);
    this.findEdge(this.frontEdge, 1);
    this.findEdge(this.backEdge, -1);
  }

  /** The camera is the same for every point, so six numbers are enough. The toes point to the left. */
  private look(turn: number): void {
    const { scale, lean, pose, view } = this.stand;
    if (view) {
      for (let i = 0; i < view.length; i++) this.camera[i] = scale * view[i]!;
      return;
    }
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
    const { cuts, stand, pivot } = this;
    const { slices, weights } = this.shape;
    const [ax, bx, cx, ay, by, cy] = this.camera as unknown as readonly number[];
    for (let row = 0; row < ROWS; row++) {
      let frontX = 0;
      let frontY = 0;
      let backX = 0;
      let backY = 0;
      let half = 0;
      let inward = 0;
      for (let i = 0; i < slices.length; i++) {
        const weight = weights[row * slices.length + i]!;
        if (weight === 0) continue;
        frontX += weight * cuts[i * CUT]!;
        frontY += weight * cuts[i * CUT + 1]!;
        backX += weight * cuts[i * CUT + 2]!;
        backY += weight * cuts[i * CUT + 3]!;
        half += weight * cuts[i * CUT + 4]!;
        inward += weight * cuts[i * CUT + 5]!;
      }
      const middleX = (frontX + backX) / 2 - pivot.x;
      const middleY = (frontY + backY) / 2 - pivot.y;
      const deepX = (frontX - backX) / 2;
      const deepY = (frontY - backY) / 2;
      this.middleX[row] = stand.x + ax! * middleX + bx! * middleY + cx! * inward;
      this.middleY[row] = stand.y + ay! * middleX + by! * middleY + cy! * inward;
      this.frontX[row] = ax! * deepX + bx! * deepY;
      this.frontY[row] = ay! * deepX + by! * deepY;
      this.sideX[row] = cx! * half;
      this.sideY[row] = cy! * half;
      this.centimetre[row] = 2 / (Math.hypot(deepX, deepY) + half);
      this.reach[row] = this.shape.reach[row]! * this.centimetre[row]!;
    }
  }

  /** Where the ankle is on the picture, before the lower leg swings. */
  private get ankle(): Point {
    const { stand, camera, pivot } = this;
    const [ahead, up] = [-pivot.x, -SHIN_LONG - pivot.y];
    return {
      x: stand.x + camera[0]! * ahead + camera[1]! * up,
      y: stand.y + camera[3]! * ahead + camera[4]! * up,
    };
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
    const { stand, camera, pivot } = this;
    const { ahead, inward, above, out } = TOES[i]!;
    const [sin, cos] = [Math.sin(-ankle * RAD), Math.cos(-ankle * RAD)];
    // The floor under the toes.
    const [floorX, floorY] = [Math.cos((bent - ankle) * RAD), Math.sin((bent - ankle) * RAD)];
    const forward = BALL.x * cos - BALL.y * sin + floorX * ahead - floorY * above - pivot.x;
    const up = BALL.x * sin + BALL.y * cos - SHIN_LONG + floorY * ahead + floorX * above - pivot.y;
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
