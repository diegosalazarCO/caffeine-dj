// The shape of a cable that hangs from the leg, besides its swing: a soft curve, as it is a little stiff, and for one
// of them the coil of an old telephone cord.
import { partWay, smoothStep } from '../../core/lib/share.ts';
import type { Spec } from './cables.ts';
import { FULL_TURN } from './dance.ts';
import { finenessOf } from './lay.ts';

/** One point of a hanging cable: how far down it is, from 0 to 1, and how far beside its middle line and along it. */
export interface Bow {
  readonly down: number;
  /** In pixels, away from the leg. */
  readonly beside: number;
  readonly along: number;
}

/** A cable without a coil has so many points. */
const POINTS = 10;
/** A coil has so many turns, each of so many points, between two straight ends. */
const COIL = { turns: 10.5, points: 8, from: 0.27, to: 0.76 };
/** Its radius, in pixels on a Mac, and how much smaller it is along the cable. */
const COIL_RADIUS = { across: 4.4, along: 0.7 };
/** The smooth line through its points makes it smaller by this. */
const CUTS_CORNERS = (2 + Math.cos(FULL_TURN / COIL.points)) / 3;
/** It grows out of the straight cable in so many turns, and back into it. */
const GROWS = 3;

/**
 * How far a cable curves at a place, as a share of the most. The heavy plug pulls the lower half straight, so that the
 * curve is widest above the middle.
 */
const curveAt = (down: number) => (Math.sin(Math.PI * down) * (1 - 0.45 * down)) / 0.82;

/** The points of a cable that hangs so long, in pixels. */
export function bowsOf({ curve = 0, coiled }: Spec, long: number, scale: number): Bow[] {
  const wide = curve * long;
  const plain = (down: number): Bow => ({ down, beside: wide * curveAt(down), along: 0 });
  if (!coiled) return Array.from({ length: POINTS }, (_, i) => plain((i + 1) / POINTS));
  const { turns, points, from, to } = COIL;
  const radius = (COIL_RADIUS.across * finenessOf(scale)) / CUTS_CORNERS;
  const coil = Array.from({ length: turns * points + 1 }, (_, i): Bow => {
    const turned = i / points;
    const down = partWay(from, to, turned / turns);
    const loop = radius * smoothStep(0, GROWS, Math.min(turned, turns - turned));
    const angle = FULL_TURN * turned;
    return {
      down,
      beside: wide * curveAt(down) + loop * Math.sin(angle),
      along: -COIL_RADIUS.along * loop * Math.cos(angle),
    };
  });
  const straight = (a: number, b: number) =>
    [1, 2, 3].map((third) => plain(partWay(a, b, third / 4)));
  return [...straight(0, from), ...coil, ...straight(to, 1), plain(1)];
}

/** The distances between these points, from the place where the cable leaves the leg. */
export function gapsOf(bows: readonly Bow[], long: number): number[] {
  let [x, y] = [0, 0];
  return bows.map(({ down, beside, along }) => {
    const [toX, toY] = [beside, down * long + along];
    const gap = Math.hypot(toX - x, toY - y);
    [x, y] = [toX, toY];
    return gap;
  });
}
