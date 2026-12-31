// Where everything lies in the two pictures of her, in units of the drawing (1500 by 2000). The opening in her head is
// where the waves go in: on top of it in an upright film, and behind it in a wide one, as in the drawing.
import type { Point } from '../../lib/pad.ts';
import type { Stage } from './gl.ts';
import { LAYERS } from './song.ts';

export type ViewName = 'upright' | 'wide';

/** A part of the drawing that fills the picture: its middle, and how many units are as wide as the picture. */
export interface Shot extends Point {
  readonly width: number;
}

/** The strip on which the waves come. */
export interface Score {
  /** Its corner at the lip of the opening on the side of the low instruments, the way to what is to come, and the way across. */
  readonly lip: Point;
  readonly future: Point;
  readonly over: Point;
  readonly width: number;
  /** Units for a second, and how much of the future lies on the strip. */
  readonly perS: number;
  readonly aheadS: number;
  /** A wave is at its port so long after it has sounded. */
  readonly joinS: number;
}

export interface View {
  /** All that is painted: more than the film shows, because the strip sways with her head. */
  readonly stage: Stage;
  /** The whole of her, as in the drawing. The film stands still, and what moves is she. */
  readonly shot: Shot;
  readonly score: Score;
  /** The outline of the opening, of the lit edge that the waves pass first, and of the strip, as SVG paths. */
  readonly opening: string;
  readonly edge: string;
  readonly strip: string;
  /** Where each lane ends in her head: how far across the strip, and how deep behind the lip. */
  readonly ports: readonly { readonly across: number; readonly deep: number }[];
}

const COUNT = LAYERS.length;

export function viewOf(name: ViewName, beatS: number): View {
  const aheadS = 3 * beatS;
  const joinS = beatS / 2;
  if (name === 'upright') {
    const [left, right, lip, round] = [962, 1262, 352, 150];
    const [turn, top] = [572, -760];
    const arc = `A${round} ${round} 0 0 1 ${left} ${turn}`;
    return {
      stage: { x: 0, y: top, width: 1530, height: 2760 },
      shot: { x: 760, y: 652, width: 1512 },
      score: {
        lip: { x: left, y: lip },
        future: { x: 0, y: -1 },
        over: { x: 1, y: 0 },
        ...{ width: right - left, perS: (lip - top) / aheadS, aheadS, joinS },
      },
      opening: `M${left} ${lip}H${right}V${turn}${arc}Z`,
      edge: `M${left} ${lip}H${right}V${lip + 22}H${left}Z`,
      strip: `M${left} ${top}H${right}V${lip}H${left}Z`,
      ports: Array.from({ length: COUNT }, (_, i) => {
        const across = (i / (COUNT - 1) - 0.5) * 1.6 * round;
        const inside = round - 13;
        return { across: round + across, deep: turn + Math.sqrt(inside ** 2 - across ** 2) - lip };
      }),
    };
  }
  const [left, right, top, floor, round] = [1024, 1190, 380, 711, 83];
  const [from, to, far] = [410, 709, 3300];
  return {
    stage: { x: 0, y: 150, width: 3300, height: 1850 },
    shot: { x: 1604, y: 1096, width: 3200 },
    score: {
      lip: { x: right, y: to },
      future: { x: 1, y: 0 },
      over: { x: 0, y: -1 },
      ...{ width: to - from, perS: (far - right) / (1.5 * aheadS), aheadS: 1.5 * aheadS, joinS },
    },
    opening: `M${left} ${floor}V${top + round}A${round} ${round} 0 0 1 ${right} ${top + round}V${floor}Z`,
    edge: `M${left + round} ${top}A${round} ${round} 0 0 1 ${right} ${top + round}V${floor}H${right - 25}V${top + round + 12}Q${right - 27} ${top + 34} ${left + round} ${top}Z`,
    // It begins under the round of the arch, which lies over it.
    strip: `M${right - 26} ${from}H${far}V${to}H${right - 26}Z`,
    // Not higher than the round top of the arch leaves room for.
    ports: Array.from({ length: COUNT }, (_, i) => ({
      across: 18 + (i / (COUNT - 1)) * 236,
      deep: right - left - 11,
    })),
  };
}
