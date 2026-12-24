// Small plugs step aside. A plug at the end of a wire or a clip around a rope must not lie on a strong line, or the eye
// sees that line cut. So before each picture they move away from their neighbours, with the last bit of their cable.
import { asShare, smoothStep } from '../../core/lib/share.ts';
import type { Kind } from './cables.ts';
import type { Cable } from './lay.ts';
import type { Part } from './plugs.ts';
import { POINT, REACHES } from './scene.ts';

/** The page between a plug and the outline, or another strong line, in pixels. */
const PAGE = { outline: 3, other: 2 };
/** So far before that it begins to give way, in pixels, and so much of its cable moves with it, in centimetres. */
const GIVES = 4;
const BENDS = 7;
/** Lines that are so far away while the leg stands still never come near a plug, in centimetres. */
const NEAR = 5;
/** A strong line inside the leg pushes a plug by no more than this, in pixels. */
const MOST = 7;
/** And this much of such a line, to both sides of its nearest place. */
const AROUND = 9;
/** A plug between two lines needs this many rounds until both are far enough. */
const ROUNDS = 2;
/** Where along a plug its distance is measured, as shares of its length. */
const PLACES = [0, 0.5, 1];
/** What belongs right on a line stays there. */
const STAYS: readonly Part['kind'][] = ['knob', 'cuff'];
/** The lines that nothing small may lie on. */
const STRONG: readonly Kind[] = ['strong', 'rope', 'braid'];

interface Neighbour {
  readonly cable: Cable;
  /** The points of that cable that count, from the first of all points on. */
  readonly from: number;
  readonly to: number;
  /** 1 if the plug is on the left of the way down that cable, and -1 on the right. */
  readonly side: number;
  readonly isOutline: boolean;
}
interface Plug {
  readonly part: Part;
  readonly cable: Cable;
  /** How far each point of its cable moves with it, from 0 to 1. */
  readonly moves: Float32Array;
  /** The outline comes last, so that it has the last word. */
  readonly neighbours: readonly Neighbour[];
}

export class Aside {
  private readonly points: Float32Array;
  private readonly plugs: readonly Plug[];
  /**
   * What the last look found at the nearest place of a line: how far away that is, how far the plug is to the left of
   * the line there, the way to that side (1 long), and half the width of the line.
   */
  private readonly found = { far: 0, left: 0, outX: 0, outY: 0, half: 0 };

  /** All cables must have been placed on a leg that stands still. */
  constructor(
    parts: readonly Part[],
    cables: readonly Cable[],
    outline: readonly Cable[],
    points: Float32Array,
    scale: number,
  ) {
    this.points = points;
    const lines = [
      ...cables.filter((cable) => STRONG.includes(cable.spec.kind) && !outline.includes(cable)),
      ...outline,
    ];
    this.plugs = parts.flatMap((part) => {
      const { cable } = part;
      const isEnd = cable && !cable.spec.hangs && (part.at === 0 || part.at === cable.count - 1);
      if (!isEnd || STAYS.includes(part.kind)) return [];
      // The clip of a rope lies under the lines in front of it anyway.
      const minds = part.kind === 'ring' ? outline : lines;
      const neighbours = minds.flatMap((line) =>
        line === cable ? [] : this.meet(part, cable, line, NEAR * scale, outline.includes(line)),
      );
      const moves = cable.along.map(
        (at) => 1 - smoothStep(0, BENDS * scale, Math.abs(at - cable.along[part.at]!)),
      );
      return [{ part, cable, moves, neighbours }];
    });
  }

  /** Moves all of them. The cables must be in their place, and the rings and the ends of other cables not yet. */
  step(): void {
    for (const plug of this.plugs)
      for (let round = 0; round < ROUNDS; round++)
        for (const neighbour of plug.neighbours) this.give(plug, neighbour);
  }

  private meet(
    part: Part,
    cable: Cable,
    line: Cable,
    near: number,
    isOutline: boolean,
  ): Neighbour[] {
    let [nearest, at, side] = [Infinity, 0, 1];
    for (const place of PLACES)
      for (let point = line.first; point < line.first + line.count - 1; point++) {
        this.look(part, cable, place, point, point);
        const { far, left } = this.found;
        if (far < nearest) [nearest, at, side] = [far, point, Math.sign(left)];
      }
    if (nearest > near) return [];
    const [from, to] = [
      Math.max(line.first, at - AROUND),
      Math.min(line.first + line.count - 2, at + AROUND),
    ];
    return [{ cable: line, from, to, side, isOutline }];
  }

  /** Looks from a place on a plug for the nearest place on a line, between two of its points. */
  private look(part: Part, cable: Cable, place: number, from: number, to: number): void {
    const { points, found } = this;
    const at = (cable.first + part.at) * POINT;
    const behind = (cable.first + part.behind) * POINT;
    const [outX, outY] = [points[at]! - points[behind]!, points[at + 1]! - points[behind + 1]!];
    const along = (place * REACHES[part.kind] * part.high) / (Math.hypot(outX, outY) || 1);
    const x = points[at]! + outX * along;
    const y = points[at + 1]! + outY * along;
    let nearest = Infinity;
    for (let point = from; point <= to; point++) {
      const line = point * POINT;
      const downX = points[line + POINT]! - points[line]!;
      const downY = points[line + POINT + 1]! - points[line + 1]!;
      // Squares do here, as this is asked more often than anything else, and a root takes its time.
      const square = downX * downX + downY * downY || 1;
      const over = (x - points[line]!) * downX + (y - points[line + 1]!) * downY;
      const share = asShare(over / square);
      const toX = x - points[line]! - share * downX;
      const toY = y - points[line + 1]! - share * downY;
      const far = toX * toX + toY * toY;
      if (far >= nearest) continue;
      nearest = far;
      const long = Math.sqrt(square);
      found.far = Math.sqrt(far);
      found.outX = downY / long;
      found.outY = -downX / long;
      found.left = toX * found.outX + toY * found.outY;
      found.half = points[line + 2]! + share * (points[line + POINT + 2]! - points[line + 2]!);
    }
  }

  private give({ part, cable, moves }: Plug, { from, to, side, isOutline }: Neighbour): void {
    const { points, found } = this;
    const page = isOutline ? PAGE.outline : PAGE.other;
    let most = 0;
    let byX = 0;
    let byY = 0;
    for (const place of PLACES) {
      this.look(part, cable, place, from, to);
      const least = part.high / 2 + found.half + page;
      const beside = side * found.left;
      const short = least + GIVES - beside;
      if (short <= 0) continue;
      // The nearer it comes, the further it is pushed, so that it never comes nearer than `least`.
      let push = short - GIVES + GIVES * Math.exp(-short / GIVES);
      // But a line inside the leg that swings all the way past a plug lets it go again, or it would drag it along.
      if (!isOutline) push = smoothStep(-2 * least, 0, beside) * MOST * Math.tanh(push / MOST);
      if (push <= most) continue;
      most = push;
      byX = side * push * found.outX;
      byY = side * push * found.outY;
    }
    if (most === 0) return;
    for (let i = 0; i < cable.count; i++) {
      points[(cable.first + i) * POINT]! += byX * moves[i]!;
      points[(cable.first + i) * POINT + 1]! += byY * moves[i]!;
    }
  }
}
