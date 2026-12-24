// What makes one figure different from another: its limbs, their cables, how they stand in a room and how they dance.
import type { Point } from '../lib/pad.ts';
import type { Spec } from './cables.ts';
import type { Movement } from './dance.ts';
import type { Room } from './room.ts';
import type { Bend, Skin } from './skin.ts';

/** How the music moves a limb. */
export interface Steps {
  /** The strongest kick gives it a blow of this speed, and it swings back. The strongest bass holds it as far as `bass`. */
  readonly kick: {
    readonly speed: number;
    readonly bass: number;
    readonly hz: number;
    readonly damping: number;
  };
  /** How far a toe bends when it is played, in degrees, and how it swings back. */
  readonly keys: { readonly bend: number; readonly hz: number; readonly damping: number };
  /** Bends the limb for one moment. `kicked` is how far the kick has thrown it. */
  readonly bend: (bend: Bend, movement: Movement, kicked: number) => void;
  /** The furthest that all of this may ever bend it, to every side. */
  readonly furthest: readonly Omit<Bend, 'keys'>[];
}

/** Lines that a hit throws off one of the edges: in front with the kick (-1), or behind with the snare and the hats (1). */
export interface Throws {
  readonly side: 1 | -1;
  readonly edge: Spec;
  readonly lines: readonly Spec[];
}

/** A leg, or whatever else has cables of its own and moves by itself. */
export interface LimbDesign {
  readonly cables: readonly Spec[];
  /** The two cables that draw its edges: the one at 0 across, and the one at 100. */
  readonly outline: readonly [front: Spec, back: Spec];
  readonly throws: readonly Throws[];
  readonly steps: Steps;
  /** While a figure comes or goes, this limb is so far behind the first ones, in centimetres. None if it is one of them. */
  readonly after?: number;
}

/**
 * What is painted at once, from back to front. A limb can be painted in two parts, as another one may pass between
 * them. Its skin is the page, which hides what is behind it.
 */
export interface Layer {
  readonly limb: number;
  /** From here to there down the limb, as shares of it. All of it, if nothing else is said. */
  readonly from?: number;
  readonly to?: number;
  readonly hasSkin?: boolean;
}

export interface Design {
  readonly limbs: readonly LimbDesign[];
  readonly layers: readonly Layer[];
  /** What the cables of each limb lie on, where it stands in a room. All places count from the `corner` of its picture. */
  readonly bodiesIn: (room: Room, corner?: Point) => readonly Skin[];
  /** Its cables stay away from the words of the pad, which stand below the handle and to the right of it. */
  readonly sparesWords: boolean;
}
