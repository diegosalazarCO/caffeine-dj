// Where the score meets the body: for each strand of a sheet, the cable of the figure that listens to it and begins
// highest, and where its top end is in each picture, as the figure turns and sways.
import { STRAND_COUNT } from '../../core/sheet/strands.ts';
import type { Kind } from '../leg/cables.ts';
import type { Figure } from '../leg/figure.ts';
import type { Cable } from '../leg/lay.ts';
import { POINT, REACHES, STYLE } from '../leg/scene.ts';
import { PLACES } from '../leg/shape.ts';
import type { Point } from '../lib/pad.ts';
import { TOP, type Tops } from './drawing.ts';

/** A line of the score goes into a thick cable rather than into a wire, if both begin at the top. */
const WEIGHTS: Readonly<Record<Kind, number>> = {
  ...{ strong: 3, rope: 3, braid: 3, middle: 2, hair: 1, thrown: 0 },
};
/** A cable begins at the top if it begins within this share of the limb. */
const AT_THE_TOP = 0.15;
/** Plugs have a tip, into which a line goes. A clip sits around its cable. */
const TIPPED = ['jack', 'usb', 'pins'] as const;

export interface Top {
  readonly cable: Cable;
  /** The first point of the cable, and the point of the plug at its top, if it has one. */
  readonly first: number;
  readonly plug: { readonly point: number; readonly reach: number } | null;
}

export class BodyTops {
  private readonly points: Float32Array;
  private readonly tops: readonly Top[];

  constructor(figure: Figure) {
    this.points = figure.scene.points;
    const found = Array.from({ length: STRAND_COUNT }, (_, strand) => topOf(figure, strand));
    // A strand without a cable goes into that of the nearest strand that has one.
    this.tops = found.map((top, strand) => {
      const near = found
        .map((other, i) => ({ other, far: Math.abs(i - strand) }))
        .filter(({ other }) => other)
        .sort((a, b) => a.far - b.far)[0];
      if (!top && !near) throw new Error('A figure without a cable cannot play a score.');
      return top ?? near!.other!;
    });
  }

  /** Where each top is now. `corner` is where the figure's scene lies in the picture. */
  read(into: Tops, corner: Point): void {
    const { points } = this;
    this.tops.forEach(({ first, plug }, strand) => {
      const at = first * POINT;
      let [x, y] = [points[at]!, points[at + 1]!];
      let [wayX, wayY] = [points[at + POINT]! - x, points[at + POINT + 1]! - y];
      if (plug) {
        // The plug points away from its cable, so a line goes in against it, at its tip.
        const from = plug.point * POINT;
        const long = 2 * points[from + POINT]! * points[from + POINT + 1]! * plug.reach;
        [wayX, wayY] = [-points[from + 2]!, -points[from + 3]!];
        [x, y] = [points[from]! - wayX * long, points[from + 1]! - wayY * long];
      }
      const far = Math.hypot(wayX, wayY) || 1;
      into.set([x + corner.x, y + corner.y, wayX / far, wayY / far], strand * TOP);
    });
  }
}

/**
 * The cable into which the lines of a strand go: the thickest of those that begin at the top of a limb. Without one at
 * the top, the one that begins highest. None if no cable listens to the strand.
 */
export function topOf(figure: Figure, strand: number): Top | null {
  let best: Top | null = null;
  let most = -Infinity;
  for (const { cables, plugs } of figure.limbs)
    for (const cable of cables) {
      const { spec, rows, first } = cable;
      if (spec.voice !== strand || spec.thrown || spec.hidden || spec.hangs || spec.crosses)
        continue;
      const begins = PLACES[rows[0]!]!;
      // The thickest that begins at the top. Of the fine wires of a group, the one in the middle.
      const weight =
        (begins <= AT_THE_TOP ? 100 : -100 * begins) +
        10 * WEIGHTS[spec.kind] +
        spec.width -
        Math.abs((spec.nth ?? 0.5) - 0.5);
      if (weight <= most) continue;
      most = weight;
      const at = plugs.parts.findIndex(
        (part) => part.cable === cable && part.at === 0 && isTipped(part.kind),
      );
      const kind = plugs.parts[at]?.kind as (typeof TIPPED)[number] | undefined;
      best = {
        cable,
        first,
        plug: kind ? { point: plugs.firstPoint + 2 * at, reach: REACHES[kind] } : null,
      };
    }
  return best;
}

const isTipped = (kind: string): boolean => (TIPPED as readonly string[]).includes(kind);

/**
 * Gives each cable of the figure the ink of the instruments that play on its strand for the longest, and what sits on
 * it the same. `inks` has one for each strand. So most lines of the score go into a cable of their own colour, and not
 * all: a strand that two kinds of instrument share has the ink of one of them, and the first strand, which draws the
 * outline of the body, keeps the figure's own.
 */
export function dress(figure: Figure, inks: readonly number[]): void {
  const { styles } = figure.scene;
  for (const { cables, plugs } of figure.limbs) {
    const inkOf = ({ spec }: Cable) => inks[spec.voice] ?? 0;
    for (const cable of cables) styles[cable.id * STYLE + 7] = inkOf(cable);
    plugs.parts.forEach(({ cable }, i) => {
      if (cable) styles[(plugs.firstStyle + i) * STYLE + 7] = inkOf(cable);
    });
  }
}
