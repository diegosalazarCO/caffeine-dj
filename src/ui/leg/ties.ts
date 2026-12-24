// Ends that no eye should see. A wire that comes out of a sleeve or ends under a rope stays there, however both swing.
import { asShare, smoothStep } from '../../core/lib/share.ts';
import type { Spec } from './cables.ts';
import type { Cable } from './lay.ts';
import { POINT } from './scene.ts';

/** So far beside the middle of its cover an end may lie, against half the width of that. */
const COVERED = 0.8;
/** A cable goes its own way again after so many centimetres, or after this part of it if it is short. */
const [LOOSENS, OF_ALL] = [16, 0.8];

interface Tie {
  readonly cable: Cable;
  /** The point that is held, and the two points of the other cable between which it lies. */
  readonly held: number;
  readonly from: number;
  readonly to: number;
  /** How far on the way from one to the other it is, and how far to the left of that way, in pixels. */
  readonly share: number;
  readonly left: number;
  /** How far each point moves with the one that is held, from 0 to 1. */
  readonly moves: Float32Array;
}

export class Ties {
  private readonly points: Float32Array;
  private readonly ties: readonly Tie[];

  /** All cables must have been placed on a limb that stands still. `scale` is for one as large as a leg. */
  constructor(cables: readonly Cable[], points: Float32Array, scale: number) {
    this.points = points;
    const laid = (spec: Spec) => cables.find((cable) => cable.spec === spec)!;
    this.ties = cables.flatMap((cable) => {
      const { startsUnder, endsUnder } = cable.spec;
      return [
        ...(startsUnder ? [this.tie(cable, 0, laid(startsUnder), scale)] : []),
        ...(endsUnder ? [this.tie(cable, cable.count - 1, laid(endsUnder), scale)] : []),
      ];
    });
  }

  private tie(cable: Cable, end: number, cover: Cable, scale: number): Tie {
    const { points } = this;
    const held = (cable.first + end) * POINT;
    const [x, y] = [points[held]!, points[held + 1]!];
    const near = Array.from({ length: cover.count - 1 }, (_, i) => {
      const from = (cover.first + i) * POINT;
      const [downX, downY] = [
        points[from + POINT]! - points[from]!,
        points[from + POINT + 1]! - points[from + 1]!,
      ];
      const long = Math.hypot(downX, downY);
      const [toX, toY] = [x - points[from]!, y - points[from + 1]!];
      const share = asShare((toX * downX + toY * downY) / long ** 2);
      const far = Math.hypot(toX - share * downX, toY - share * downY);
      const most = COVERED * cover.half;
      const left = Math.min(most, Math.max(-most, (toX * downY - toY * downX) / long));
      return { from, share, far, left };
    });
    const { from, share, left } = near.reduce((a, b) => (b.far < a.far ? b : a));
    const loosens = Math.min(LOOSENS * scale, OF_ALL * cable.long);
    const moves = cable.along.map(
      (at) => 1 - smoothStep(0, loosens, Math.abs(at - cable.along[end]!)),
    );
    return { ...{ cable, held, from, to: from + POINT, share, left, moves } };
  }

  /** Moves the ends to where the cables that cover them are now. */
  pull(): void {
    const { points } = this;
    for (const { cable, held, from, to, share, left, moves } of this.ties) {
      const downX = points[to]! - points[from]!;
      const downY = points[to + 1]! - points[from + 1]!;
      const beside = left / (Math.hypot(downX, downY) || 1);
      const byX = points[from]! + share * downX + beside * downY - points[held]!;
      const byY = points[from + 1]! + share * downY - beside * downX - points[held + 1]!;
      for (let i = 0; i < cable.count; i++) {
        points[(cable.first + i) * POINT]! += byX * moves[i]!;
        points[(cable.first + i) * POINT + 1]! += byY * moves[i]!;
      }
    }
  }
}
