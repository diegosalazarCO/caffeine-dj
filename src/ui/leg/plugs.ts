// Everything that is no cable: the plugs, beads and clips, the five toes, and in a mix the plugs that run down the leg.
import { smoothStep } from '../../core/lib/share.ts';
import type { Handover } from './handover.ts';
import { isPlug, plugHigh } from './hang.ts';
import type { Cable } from './lay.ts';
import { Runner } from './runner.ts';
import { PARTS, POINT, REACHES, STYLE } from './scene.ts';
import { PLACES, type Tip } from './shape.ts';
import type { Skin } from './skin.ts';
import { lookOf } from './stand.ts';

/** How wide the page shows around a plug, in pixels. One that runs down the leg clears a place for itself. */
const [GAP, CLEARS] = [1.3, 3];
/** A small plug makes room for one that runs by: it is gone when that one is so near, and back so far away, in pixels. */
const [GONE, BACK] = [4, 22];
/** A clip stands out over its rope by this much on each side, in pixels. */
const CLIP_OVER = 0.6;
/** How far the metal of a toe slides out when it is played, in heights of its grip. The big one is large anyway. */
const SLIDE = { big: 0.7, small: 1.2 };
/** From its back end to the tip of its metal a toe looks about this long, in heights, as it points a little at us. */
const TOE_LONG = 0.85 * REACHES.metal;

export interface Part {
  readonly kind: keyof typeof PARTS;
  /** In pixels. */
  readonly high: number;
  /** The cable it sits on or runs down, or null for a toe. */
  readonly cable: Cable | null;
  /** Its point on that cable, and the one beside it from which it points away. Both are `RUNS` if it runs. */
  readonly at: number;
  readonly behind: number;
  /** Which toe it is, and otherwise -1. */
  readonly toe: number;
}
const RUNS = -1;

/** All of them, from back to front. */
export function partsOf(cables: readonly Cable[], tips: readonly Tip[], scale: number): Part[] {
  const toes = tips.map(({ size }, toe) => ({
    ...{ high: size * scale, cable: null, at: 0, behind: 0, toe },
  }));
  return [
    ...cables.flatMap((cable) => fixedOn(cable, scale)),
    ...cables.filter(({ plug }) => plug).flatMap(runningOn),
    // The big toe is nearest.
    ...toes.reverse().flatMap((toe): Part[] =>
      tips[toe.toe]!.nail
        ? [{ ...toe, kind: 'nail' }]
        : [
            { ...toe, kind: 'metal' },
            { ...toe, kind: 'grip' },
          ],
    ),
  ];
}

/** What always sits on a cable. */
function fixedOn(cable: Cable, scale: number): Part[] {
  const { spec, count, half, rows } = cable;
  const part = (kind: Part['kind'], at: number, behind: number): Part => {
    const high = isPlug(kind) ? plugHigh(kind, scale, spec.size) : 2 * (half + CLIP_OVER);
    return { kind, high, cable, at, behind, toe: -1 };
  };
  const beadAt = () =>
    spec.hangs
      ? rows.length - 1 + Math.round((spec.bead! / 100) * (count - rows.length))
      : rows.findIndex((row) => 100 * PLACES[row]! >= spec.bead!);
  const bead = spec.bead ? beadAt() : 0;
  return [
    ...(spec.top ? [part(spec.top, 0, 1)] : []),
    ...(spec.end ? [part(spec.end, count - 1, count - 2)] : []),
    ...(bead ? [part('bead', bead, bead - 1)] : []),
  ];
}

/** What runs down a cable in a mix. */
function runningOn(cable: Cable): Part[] {
  const part = { cable, high: cable.plug, at: RUNS, behind: RUNS, toe: -1 };
  return [
    { ...part, kind: 'socket' },
    { ...part, kind: 'jack' },
  ];
}

/** So high is a plug that is as long as what sits at the end of a cable. */
function endHigh({ spec, half }: Cable, tips: readonly Tip[], scale: number): number {
  const { toe, end, size } = spec;
  if (toe !== undefined) return (tips[toe]!.size * scale * TOE_LONG) / REACHES.jack;
  return end && isPlug(end) ? (plugHigh(end, scale, size) * REACHES[end]) / REACHES.jack : half / 4;
}

export class Plugs {
  readonly parts: readonly Part[];
  private readonly scale: number;
  private readonly points: Float32Array;
  private readonly styles: Float32Array;
  readonly firstPoint: number;
  readonly firstStyle: number;
  private readonly runners: ReadonlyMap<Cable, Runner>;

  /** They have their points and styles after those of the cables. */
  constructor(
    parts: readonly Part[],
    tips: readonly Tip[],
    scale: number,
    points: Float32Array,
    styles: Float32Array,
    firstPoint: number,
    firstStyle: number,
  ) {
    this.parts = parts;
    this.scale = scale;
    this.points = points;
    this.styles = styles;
    this.firstPoint = firstPoint;
    this.firstStyle = firstStyle;
    this.runners = new Map(
      parts.flatMap(({ kind, cable, at }) =>
        cable && kind === 'jack' && at === RUNS
          ? [[cable, new Runner(cable, endHigh(cable, tips, scale))]]
          : [],
      ),
    );
    parts.forEach(({ kind, high, at }, i) => {
      styles[(firstStyle + i) * STYLE] = PARTS[kind];
      styles[(firstStyle + i) * STYLE + 1] = high / 2;
      styles[(firstStyle + i) * STYLE + 2] = at === RUNS ? CLEARS : GAP;
    });
  }

  /** `keys` is how strongly each toe is played, from 0 to 1. All cables must have been placed. */
  place(body: Skin, handover: Handover, keys: Float64Array): void {
    for (const runner of this.runners.values()) this.breakCable(runner, body, handover);
    for (let i = 0; i < this.parts.length; i++) {
      const part = this.parts[i]!;
      if (part.cable === null) this.placeToe(i, part, body, keys[part.toe]!);
      else if (part.at === RUNS) this.placeRunner(i, part, this.runners.get(part.cable)!);
      else this.placeFixed(i, part, part.cable);
    }
  }

  /** Breaks a cable where it goes over to the next song just now. */
  private breakCable(runner: Runner, body: Skin, handover: Handover): void {
    const { toe } = runner.cable.spec;
    runner.follow(this.points, handover, toe === undefined ? null : body.toes[toe]!);
    const at = runner.cable.id * STYLE + 5;
    this.styles[at] = runner.from;
    this.styles[at + 1] = runner.to;
  }

  private put(i: number, x: number, y: number, toX: number, toY: number, high: number, look = 1) {
    const { points } = this;
    const at = (this.firstPoint + 2 * i) * POINT;
    const long = Math.hypot(toX, toY) || 1;
    points[at] = x;
    points[at + 1] = y;
    points[at + 2] = toX / long;
    points[at + 3] = toY / long;
    points[at + 4] = high / 2;
    points[at + 5] = look;
  }

  private placeFixed(i: number, { kind, at, behind, high }: Part, { first, spec }: Cable): void {
    const { points } = this;
    const here = (first + at) * POINT;
    const from = (first + behind) * POINT;
    const x = points[here]!;
    const y = points[here + 1]!;
    const wayX = x - points[from]!;
    const wayY = y - points[from + 1]!;
    // A clip holds its rope together, so it stays, and so does a jewel. A loose cable would look torn without its plug.
    const stays = kind === 'ring' || kind === 'knob' || spec.hangs;
    const seen = stays ? 1 : this.besideRunners(x, y, high);
    this.put(i, x, y, wayX, wayY, high * seen);
  }

  /** How much of a small plug is there, from 0 to 1. */
  private besideRunners(x: number, y: number, high: number): number {
    let seen = 1;
    for (const runner of this.runners.values())
      if (runner.high > 0)
        seen = Math.min(seen, smoothStep(GONE, BACK, runner.distanceTo(x, y) - high));
    return seen;
  }

  private placeRunner(i: number, { kind }: Part, runner: Runner): void {
    const { x, y, wayX, wayY, high, socketX, socketY, socketWayX, socketWayY, socketHigh } = runner;
    if (kind === 'socket') this.put(i, socketX, socketY, socketWayX, socketWayY, socketHigh);
    else this.put(i, x, y, wayX, wayY, high);
  }

  private placeToe(i: number, { kind, high, toe }: Part, body: Skin, key: number): void {
    const { x, y, alongX, alongY } = body.toes[toe]!;
    const look = lookOf(alongX, alongY, this.scale);
    const long = Math.hypot(alongX, alongY) || 1;
    const slides = toe === 0 ? SLIDE.big : SLIDE.small;
    const slide = kind === 'metal' ? (slides * key * high * look) / long : 0;
    this.put(i, x + alongX * slide, y + alongY * slide, alongX, alongY, high, look);
  }
}
