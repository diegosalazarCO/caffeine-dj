// What the cables of a limb lie on. For each of its rows it says where the two edges are, and where the plugs at its end
// are. A leg is a body that a camera sees (`Body`), and a finger is drawn flat (`Ribbon`). The cables need not know which.
import type { Point } from '../lib/pad.ts';
import { RAD, ROWS, type Form } from './shape.ts';

/** Where a limb is in a room, and how large. */
export interface Place extends Point {
  /** Pixels for a centimetre. */
  readonly scale: number;
}

/** What moves a limb at one moment. Each kind of limb takes from it what it can do. */
export interface Bend {
  /** Around its own line, in degrees. */
  turn: number;
  /** How far the toes are off the floor for a tap, from 0 to 1. */
  lift: number;
  /** How far the hip has given way, in centimetres. */
  give: number;
  /** How far each toe is bent up besides, in degrees. The big one first. */
  readonly keys: Float64Array;
  /** How far the foot is bent up at the ankle, and how far it swings around it on the picture, with the clock. In degrees. */
  flex?: number;
  swing?: number;
  /** How far the lower leg and its foot swing around the knee on the picture, with the clock, in degrees. */
  sway?: number;
}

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

export abstract class Skin {
  /** For each row, in pixels: the middle of the limb, the way to its front and the way to its inner side. */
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
  readonly toes: readonly Toe[];
  abstract readonly stand: Place;
  abstract readonly shape: Form;

  constructor({ tips }: Form) {
    this.toes = tips.map(() => ({
      ...{ x: 0, y: 0, alongX: 0, alongY: 0, acrossX: 0, acrossY: 0 },
    }));
  }

  /** Works out everything anew. */
  abstract bend(bend: Bend): void;

  /** Turns the limb on the picture around a joint, with the clock. Each row and each toe takes its share of it. */
  protected swing(
    joint: Point,
    degrees: number,
    shares: ArrayLike<number>,
    ofToes: ArrayLike<number>,
  ): void {
    const { middleX, middleY, frontX, frontY, sideX, sideY, toes } = this;
    const { x: aroundX, y: aroundY } = joint;
    let [cos, sin] = [1, 0];
    const turned = (xs: Float64Array, ys: Float64Array, row: number, x = 0, y = 0) => {
      const [toX, toY] = [xs[row]! - x, ys[row]! - y];
      xs[row] = x + toX * cos - toY * sin;
      ys[row] = y + toX * sin + toY * cos;
    };
    for (let row = 0; row < ROWS; row++) {
      const share = shares[row]!;
      if (share === 0) continue;
      [cos, sin] = [Math.cos(share * degrees * RAD), Math.sin(share * degrees * RAD)];
      turned(middleX, middleY, row, aroundX, aroundY);
      turned(frontX, frontY, row);
      turned(sideX, sideY, row);
    }
    for (let i = 0; i < toes.length; i++) {
      const toe = toes[i]!;
      const share = ofToes[i]!;
      [cos, sin] = [Math.cos(share * degrees * RAD), Math.sin(share * degrees * RAD)];
      const [toX, toY] = [toe.x - aroundX, toe.y - aroundY];
      toe.x = aroundX + toX * cos - toY * sin;
      toe.y = aroundY + toX * sin + toY * cos;
      const { alongX, alongY, acrossX, acrossY } = toe;
      toe.alongX = alongX * cos - alongY * sin;
      toe.alongY = alongX * sin + alongY * cos;
      toe.acrossX = acrossX * cos - acrossY * sin;
      toe.acrossY = acrossX * sin + acrossY * cos;
    }
  }
}

/** A place on the skin in a row, at an angle around the limb from its front. `depth` is 1 on the skin and 0 in the middle. */
export function skinAt(
  body: Skin,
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
