// Fine lines that only a real hit in a loud passage throws off the outline: the kick in front, the snare and the hats
// behind. Each hit is one long wave that runs down the leg, so its lines are smooth whatever the sound was like.
import { partWay, smoothStep } from '../../core/lib/share.ts';
import type { Cable } from './lay.ts';
import { keepIn, type Walls } from './room.ts';
import { POINT } from './scene.ts';
import { PLACES } from './shape.ts';
import type { Skin } from './skin.ts';
import { RUN_S, slowerOf, type Ears, type Sounds } from './sounds.ts';
import { stepsIn } from './swing.ts';

/** Below this a sound is no hit, and in a passage with less thrill than this no hit throws lines. */
const [HEARD, THRILLS] = [0.25, 0.75];
/**
 * Only a hit that is as loud as this against the loudest of late throws lines, and right after one it must be louder
 * still, as they are an accent. That fades in this time, in seconds: sooner for the kick in front.
 */
const [HIT, AGAIN] = [0.8, 1.2];
const TIRED_S = { front: 2.2, behind: 4.5 };
/** The loudest of late is forgotten in this time, in seconds. */
const FORGETS_S = 25;
/** So long after a hit a stronger moment of it still counts, and no other hit throws lines. In seconds. */
const [LISTENS_S, AGAIN_S] = [0.07, 0.42];
/** At most so many hits are on the leg at a time. */
const HITS = 3;
/** A line leaves the leg in this time, and then flies on a little further while it becomes finer and is gone. */
const [LEAVES_S, FADES_S, GONE_S, FURTHER] = [0.19, 0.17, 0.42, 0.2];
/** How far they fly, in centimetres: past the open outline, and past each other. Each starts a little later. */
const FLIES = { first: 0.75, apart: 0.55, more: 0.05, laterS: 0.012 };
/** The outline is smoothed over so many centimetres to both sides before a line follows it, or it would have corners. */
const SMOOTH = 7;
/** The part of the outline over which a line leaves it and comes back, at its beginning and at its end. */
const [BEGINS, ENDS] = [0.3, 0.3];

/** One side of the leg. Its lines lie on the same rows of the skin as the cable of the outline there. */
export class Rings {
  private readonly body: Skin;
  private readonly points: Float32Array;
  private readonly walls: Walls;
  readonly edge: Cable;
  /** 1 behind the leg, where the way out is on the left of the way down, and -1 in front. */
  private readonly side: 1 | -1;
  private readonly lines: readonly Cable[];
  private readonly count: number;
  /** How long ago each hit was, and how strong. The last one is the newest. */
  private readonly ages = new Float64Array(HITS).fill(Infinity);
  private readonly strengths = new Float64Array(HITS);
  /** How loud this side has been of late. */
  private loudest = 0;
  /** How many times slower than the song the time of the limb passes for the ears that were heard last. */
  private slower = 1;
  /** For each point the first one near it, and what all near ones count, one after the other. */
  private readonly near: Int16Array;
  private readonly counts: Float64Array;
  private readonly width: number;
  /** The smoothed outline. */
  private readonly smoothX: Float64Array;
  private readonly smoothY: Float64Array;

  /** `lines` begin on the same row of the skin as `edge`, and end before it leaves the skin. */
  constructor(
    side: 1 | -1,
    edge: Cable,
    lines: readonly Cable[],
    body: Skin,
    points: Float32Array,
    walls: Walls,
  ) {
    this.body = body;
    this.points = points;
    this.walls = walls;
    this.side = side;
    this.edge = edge;
    this.lines = lines;
    this.count = lines[0]!.count;
    const { along, rows } = edge;
    const reach = SMOOTH * body.stand.scale;
    const weigh = (i: number, k: number) => {
      const far = Math.abs(along[k]! - along[i]!) / reach;
      // As much as the piece of the outline around it is long. At both ends the window becomes smaller.
      const long = along[Math.min(rows.length - 1, k + 1)]! - along[Math.max(0, k - 1)]!;
      return far < 1 ? long * (1 + Math.cos(Math.PI * far)) : 0;
    };
    const all = Array.from({ length: this.count }, (_, i) => {
      const weights = Array.from(rows, (_, k) => weigh(i, k));
      const from = weights.findIndex((weight) => weight > 0);
      const list = weights.filter((weight) => weight > 0);
      const sum = list.reduce((a, b) => a + b, 0);
      return { from, list: list.map((weight) => weight / sum) };
    });
    this.width = Math.max(...all.map(({ list }) => list.length));
    this.near = Int16Array.from(all, ({ from }) => from);
    this.counts = new Float64Array(this.count * this.width);
    all.forEach(({ list }, i) => this.counts.set(list, i * this.width));
    this.smoothX = new Float64Array(this.count);
    this.smoothY = new Float64Array(this.count);
  }

  get isStill(): boolean {
    return this.ages[HITS - 1]! > GONE_S + this.slower * RUN_S;
  }

  /** Hears what happened in the last `dtS`, and lets the lines fly on. */
  hear(sounds: Sounds, ears: Ears, crossed: number, dtS: number): void {
    const { ages, strengths } = this;
    const steps = dtS > 0 ? stepsIn(dtS) : 0;
    const { voice } = this.lines[0]!.spec;
    const tiredS = this.side < 0 ? TIRED_S.front : TIRED_S.behind;
    const thrills = ears.thrill(crossed) > THRILLS;
    this.slower = slowerOf(ears);
    for (let step = 1; step <= steps; step++) {
      for (let k = 0; k < HITS; k++) ages[k]! += dtS / steps;
      const agoS = (dtS * (1 - step / steps)) / this.slower;
      const level = sounds.level(ears, voice, agoS, crossed);
      const share = level / Math.max(HEARD, this.loudest);
      this.loudest = Math.max(level, this.loudest * Math.exp(-dtS / steps / FORGETS_S));
      const sinceS = ages[HITS - 1]!;
      if (sinceS > AGAIN_S) {
        if (!thrills || share < partWay(HIT, AGAIN, Math.exp(-sinceS / tiredS))) continue;
        ages.copyWithin(0, 1);
        strengths.copyWithin(0, 1);
        ages[HITS - 1] = 0;
        strengths[HITS - 1] = 0;
      }
      if (ages[HITS - 1]! < LISTENS_S)
        strengths[HITS - 1] = Math.max(
          strengths[HITS - 1]!,
          partWay(0.6, 1, smoothStep(HIT, 1, level / this.loudest)),
        );
    }
  }

  /** Puts all lines beside the outline, which has its place already. */
  place(): void {
    if (this.isStill) {
      for (const { first, count } of this.lines)
        for (let i = 0; i < count; i++) this.points[(first + i) * POINT + 2] = 0;
      return;
    }
    this.smooth();
    for (const line of this.lines) this.placeLine(line);
  }

  private smooth(): void {
    const { points, edge, near, counts, width, smoothX, smoothY } = this;
    for (let i = 0; i < this.count; i++) {
      let x = 0;
      let y = 0;
      for (let k = 0; k < width; k++) {
        const counted = counts[i * width + k]!;
        if (counted === 0) break;
        const at = (edge.first + near[i]! + k) * POINT;
        x += counted * points[at]!;
        y += counted * points[at + 1]!;
      }
      smoothX[i] = x;
      smoothY[i] = y;
    }
  }

  private placeLine(line: Cable): void {
    const { points, edge, side, smoothX, smoothY, ages, strengths, count, body } = this;
    const { scale } = body.stand;
    const which = line.spec.thrown!;
    const far = FLIES.first + FLIES.apart * which + FLIES.more * which * which;
    const long = line.along[count - 1]!;
    for (let i = 0; i < count; i++) {
      const place = PLACES[line.rows[i]!]!;
      const share = line.along[i]! / long;
      const ends = smoothStep(0, BEGINS, share) * (1 - smoothStep(1 - ENDS, 1, share));
      let out = 0;
      let wide = 0;
      for (let k = 0; k < HITS; k++) {
        const sinceS = ages[k]! - this.slower * (RUN_S * place) - FLIES.laterS * which;
        if (sinceS <= 0 || sinceS > GONE_S) continue;
        const left = smoothStep(0, LEAVES_S, sinceS);
        const flown = left * (1 + (FURTHER * sinceS) / GONE_S);
        out = partWay(out, flown * strengths[k]! * ends, left);
        wide = partWay(wide, 1 - smoothStep(FADES_S, GONE_S, sinceS), left);
      }
      const before = Math.max(0, i - 1);
      const after = Math.min(count - 1, i + 1);
      const downX = smoothX[after]! - smoothX[before]!;
      const downY = smoothY[after]! - smoothY[before]!;
      const down = Math.hypot(downX, downY) || 1;
      const from = (edge.first + i) * POINT;
      const at = (line.first + i) * POINT;
      const leaves = Math.min(1, 2 * out);
      const flies = (side * out * far * scale) / down;
      points[at] = partWay(points[from]!, smoothX[i]!, leaves) + downY * flies;
      points[at + 1] = partWay(points[from + 1]!, smoothY[i]!, leaves) - downX * flies;
      points[at + 2] = line.half * wide * smoothStep(0.05, 0.35, out);
      points[at + 3] = line.along[i]!;
    }
    keepIn(points, line.first, count, 0, this.walls);
  }
}
