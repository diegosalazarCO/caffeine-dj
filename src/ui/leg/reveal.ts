// Draws a figure from the hip to the toes, or takes it away in the same direction, while it makes way for another one. A
// front runs down each limb. Where it has not been, a cable has no width, and at the front it ends in a point. The skin stays
// all the time: it has the colour of the page, and what it hides in the whole figure must not show for a moment before.
import { passed } from './handover.ts';
import type { Cable } from './lay.ts';
import type { Limb } from './limb.ts';
import { POINT, STYLE, type Scene } from './scene.ts';
import { PLACES } from './shape.ts';

/** On some cables the front is behind that on others, by up to this share of the leg. */
const LATE = 0.22;
/** The point at the front is as long as this part of the way, so that it is no jump for a large figure either. */
const SOFT = 0.2;

/** How much is there of a place on a cable, which is so many pixels along it: from 0 to 1. */
type There = (cable: Cable, along: number) => number;

export class Reveal {
  private readonly points: Float32Array;
  private readonly styles: Float32Array;
  /** For each cable how far the front goes before it begins, in pixels. */
  private readonly limbs: readonly {
    readonly limb: Limb;
    readonly ways: ReadonlyMap<Cable, number>;
  }[];
  /** How long the point at the front is, and how far the front has to go until all of it is there. In pixels. */
  private readonly soft: number;
  private readonly far: number;

  constructor(limbs: readonly Limb[], { points, styles }: Pick<Scene, 'points' | 'styles'>) {
    this.points = points;
    this.styles = styles;
    this.limbs = limbs.map((limb) => {
      const [edge] = limb.outline;
      const long = edge.long / (1 - PLACES[edge.rows[0]!]!);
      const wayOf = ({ rows, chance }: Cable) =>
        limb.after + long * (PLACES[rows[0]!]! + LATE * chance);
      return { limb, ways: new Map(limb.cables.map((cable) => [cable, wayOf(cable)])) };
    });
    const ends = this.limbs.flatMap(({ ways }) => [...ways].map(([{ long }, from]) => from + long));
    this.soft = SOFT * Math.max(...ends);
    // One pixel more, as the points are rounded, or a hair would stay.
    this.far = Math.max(...ends) + this.soft + 1;
  }

  /** Takes away what is not there, for a `way` from 0 to 2. Everything must be in its place, and as wide as it would be. */
  hide(way: number): void {
    const goes = way > 1;
    const front = this.far * (goes ? way - 1 : way);
    for (const { limb, ways } of this.limbs) {
      /** How much is there of a place on a cable. */
      const there = (cable: Cable, along: number) => {
        const been = passed(front - ways.get(cable)!, along, this.soft);
        return goes ? 1 - been : been;
      };
      for (const cable of limb.cables) this.hideCable(cable, there);
      this.hideParts(limb, there);
    }
  }

  private hideCable(cable: Cable, there: There): void {
    const { first, count, along } = cable;
    // With the points beyond both ends, which only bend the line.
    for (let i = -1; i <= count; i++)
      this.points[(first + i) * POINT + 2]! *= there(cable, along[i] ?? (i < 0 ? 0 : cable.long));
  }

  /** What sits on a cable goes with it, and a toe with the end of the strong cable that goes into it. */
  private hideParts({ plugs, toeCables }: Limb, there: There): void {
    plugs.parts.forEach(({ cable, at, toe }, i) => {
      const on = cable ?? toeCables[toe]!;
      // One that runs down a cable in a mix is where that cable is broken.
      const running = () => this.styles[on.id * STYLE + 5]!;
      const along = !cable ? on.long : at < 0 ? running() : on.along[at]!;
      this.points[(plugs.firstPoint + 2 * i) * POINT + 4]! *= there(on, along);
    });
  }
}
