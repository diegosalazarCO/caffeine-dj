// A limb that is drawn flat: a finger, an arm, a cigarette. Its two edges are lines on a sheet, and its cables lie between
// them. It has no far side that a turn would show, but it bends at its joints as a leg does.
import type { Point } from '../lib/pad.ts';
import { partWay } from '../../core/lib/share.ts';
import { PLACES, RAD, ROWS, weigh, type Form, type Tip } from './shape.ts';
import { REACHES } from './scene.ts';
import { Skin, type Bend, type Place } from './skin.ts';
import { SLENDER } from './stand.ts';

/** So many pixels of a sheet are a centimetre. */
export const SHEET = 20;

/** Where a limb turns, and how much of that each place on the sheet takes on, from 0 to 1. */
export interface Joint extends Point {
  /** What turns it, of all that moves a limb. `key` is the one of its tip. */
  readonly by: 'flex' | 'swing' | 'sway' | 'key';
  readonly share: (at: Point, place: number) => number;
}
/** What sits at the end of a flat limb, and where: the back end of it, and the way it points in, in degrees with the clock from the right. */
export interface DrawnTip extends Omit<Tip, 'leaves'>, Point {
  readonly way: number;
  /** How long it is, in heights. */
  readonly long: number;
}
interface Drawing extends Pick<Form, 'size'> {
  /** Both edges, from the beginning to the end, as "x,y x,y" on the sheet. The two have the same number of points. */
  readonly edges: readonly [front: string, back: string];
  /** How far a wave may push a cable at each place, in centimetres, and how much of its swing a string has there. */
  readonly reach: (place: number) => number;
  readonly lively: (place: number) => number;
  readonly tips?: readonly DrawnTip[];
  readonly joints?: readonly Joint[];
}

/** A flat limb at rest. For each row the middle and the way from there to the front edge, in centimetres of the sheet. */
export interface Flat extends Form {
  readonly tips: readonly (DrawnTip & Tip)[];
  readonly middleX: Float64Array;
  readonly middleY: Float64Array;
  readonly frontX: Float64Array;
  readonly frontY: Float64Array;
  /** The shares of each row and of each tip have been worked out. */
  readonly joints: readonly (Pick<Joint, 'by' | 'x' | 'y'> & {
    readonly rows: Float64Array;
    readonly tips: readonly number[];
  })[];
}

export const pointsOn = (line: string): Point[] =>
  line.split(' ').map((point) => {
    const [x, y] = point.split(',').map(Number);
    return { x: x!, y: y! };
  });

export function flat({ edges, reach, lively, tips = [], joints = [], size }: Drawing): Flat {
  const [front, back] = edges.map(pointsOn) as [Point[], Point[]];
  if (front.length !== back.length) throw new RangeError('Both edges need as many points');
  /** As far down as both edges are long on the way there. */
  const down = [0];
  for (let i = 1; i < front.length; i++) {
    const long = (line: readonly Point[]) =>
      Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y);
    down.push(down[i - 1]! + long(front) + long(back));
  }
  const weights = weigh(
    down.map((at) => at / down.at(-1)!),
    () => 0,
  );
  const rowsOf = (of: (a: Point, b: Point) => number) =>
    Float64Array.from({ length: ROWS }, (_, row) =>
      front.reduce(
        (sum, a, i) => sum + (weights[row * front.length + i]! * of(a, back[i]!)) / SHEET,
        0,
      ),
    );
  const rows = {
    middleX: rowsOf((a, b) => (a.x + b.x) / 2),
    middleY: rowsOf((a, b) => (a.y + b.y) / 2),
    frontX: rowsOf((a, b) => (a.x - b.x) / 2),
    frontY: rowsOf((a, b) => (a.y - b.y) / 2),
  };
  const { middleX, middleY } = rows;
  return {
    ...{ ...rows, size },
    tips: tips.map((tip) => ({ ...tip, leaves: placeOn(rows, tip, 1).down })),
    reach: PLACES.map(reach),
    lively: PLACES.map(lively),
    // It has as many rows as a whole leg, which is more than its lines need.
    ...{ step: 2, slim: () => 0, opensTop: 0, cuts: () => 0 },
    joints: joints.map(({ by, x, y, share }) => ({
      ...{ by, x: x / SHEET, y: y / SHEET },
      rows: Float64Array.from(PLACES, (place, row) =>
        share({ x: middleX[row]! * SHEET, y: middleY[row]! * SHEET }, place),
      ),
      tips: tips.map((tip) => share(tip, 1)),
    })),
  };
}

export class Ribbon extends Skin {
  readonly stand: Place;
  readonly shape: Flat;
  private readonly bendsTips: boolean;

  /** `stand` is where the corner of the sheet is. */
  constructor(stand: Place, shape: Flat) {
    super(shape);
    this.stand = stand;
    this.shape = shape;
    this.bendsTips = shape.joints.every(({ by }) => by !== 'key');
    this.backEdge.fill(Math.PI);
    for (let row = 0; row < ROWS; row++) {
      this.centimetre[row] = 1 / Math.hypot(shape.frontX[row]!, shape.frontY[row]!);
      this.reach[row] = shape.reach[row]! * this.centimetre[row]!;
    }
  }

  bend(bend: Bend): void {
    const { stand, shape } = this;
    const { x, y, scale } = stand;
    for (let row = 0; row < ROWS; row++) {
      this.middleX[row] = x + scale * shape.middleX[row]!;
      this.middleY[row] = y + scale * shape.middleY[row]!;
      this.frontX[row] = scale * shape.frontX[row]!;
      this.frontY[row] = scale * shape.frontY[row]!;
    }
    this.toes.forEach((toe, i) => {
      const { way, long, nail, ...at } = shape.tips[i]!;
      const turned = (way + (this.bendsTips ? bend.keys[i]! : 0)) * RAD;
      const looks = (scale * long) / (SLENDER * REACHES[nail ? 'nail' : 'metal']);
      const [cos, sin] = [looks * Math.cos(turned), looks * Math.sin(turned)];
      toe.x = x + (scale * at.x) / SHEET;
      toe.y = y + (scale * at.y) / SHEET;
      [toe.alongX, toe.alongY, toe.acrossX, toe.acrossY] = [cos, sin, -sin, cos];
    });
    for (const joint of shape.joints) {
      const degrees = joint.by === 'key' ? bend.keys[0]! : (bend[joint.by] ?? 0);
      if (degrees === 0) continue;
      const at = { x: x + scale * joint.x, y: y + scale * joint.y };
      this.swing(at, degrees, joint.rows, joint.tips);
    }
  }
}

type Rows = Pick<Flat, 'middleX' | 'middleY' | 'frontX' | 'frontY'>;
/**
 * Where a point of the sheet is on a limb: how far down it is and how far across, as shares. Where a limb bends, several cuts
 * go through a point. Then the one counts that is nearest to `near`, and none before `from`.
 */
function placeOn({ middleX, middleY, frontX, frontY }: Rows, { x, y }: Point, near = 0, from = 0) {
  let [least, down, across] = [Infinity, 0, 0];
  /** How far beside the cut through a row it is, in centimetres, and how far along that cut, from 1 at the front to -1. */
  let [a, alongA] = [0, 0];
  for (let row = 0; row < ROWS; row++) {
    const toX = x / SHEET - middleX[row]!;
    const toY = y / SHEET - middleY[row]!;
    const [cutX, cutY] = [frontX[row]!, frontY[row]!];
    const long = Math.hypot(cutX, cutY);
    const b = (toX * cutY - toY * cutX) / long;
    const alongB = (toX * cutX + toY * cutY) / long ** 2;
    if (row > 0 && PLACES[row]! >= from) {
      const share = a * b <= 0 ? a / (a - b || 1) : Math.abs(a) > Math.abs(b) ? 1 : 0;
      const at = partWay(PLACES[row - 1]!, PLACES[row]!, share);
      const along = partWay(alongA, alongB, share);
      const beyond = Math.max(0, Math.abs(along) - 1);
      const far = Math.abs(partWay(a, b, share)) + BEYOND * beyond + APART * Math.abs(at - near);
      if (at >= from && far < least) {
        [least, down] = [far, at];
        across = Math.acos(Math.min(1, Math.max(-1, along))) / Math.PI;
      }
    }
    [a, alongA] = [b, alongB];
  }
  return { down, across };
}
/** How much it counts against a cut that the point lies beyond its end, and that it is far from the last one. */
const [BEYOND, APART] = [4, 6];

/**
 * Turns a line that was drawn on the sheet, "x,y x,y", into the way of a cable over a limb. Each of its points lies further
 * down the limb than the one before. With `crosses` the line goes across the limb instead, and may go down and up again.
 */
export function wayOver(shape: Rows, line: string, crosses = false): string {
  const points = pointsOn(line);
  let last: number | null = null;
  return points
    .map((point) => {
      const { down, across } = placeOn(
        shape,
        point,
        ...((last === null ? [0.5] : [last, crosses ? 0 : last + 1e-4]) as [number, number?]),
      );
      last = down;
      return `${(100 * down).toFixed(2)}/${(100 * across).toFixed(1)}`;
    })
    .join(' ');
}
