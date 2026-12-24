import { indexOfValue, valueAtIndex } from '../core/lib/series.ts';
import { valueAtBeat, type Point } from '../core/plan.ts';

/** Length of the ramp that a sudden change becomes. It ends on the beat, so the beat is whole. */
export const STEP_S = 0.005;
/** Straight pieces that stand in for one curve. The error stays under 0.003 dB of a fade. */
const PIECES = 32;

/** A value that is reached at a time, in a straight line from the one before it. */
export type Knot = readonly [atS: number, value: number];

/**
 * Draws a lane of a plan as straight lines on the audio clock. `beatTimesS` has the time of every beat,
 * and beats may be uneven. Until 5 ms before its first point the lane keeps the value `before`.
 */
export function laneKnots(
  points: readonly Point[],
  beatTimesS: readonly number[],
  before: number,
): Knot[] {
  const knots: Knot[] = [];
  for (const [i, [beat, value, curve]] of points.entries()) {
    const from = points[i - 1];
    const atS = valueAtIndex(beatTimesS, beat);
    const almostS = atS - STEP_S;
    if (from && curve !== 'step' && value !== from[1])
      for (const inside of splitCurve(from[0], beat)) {
        const insideS = valueAtIndex(beatTimesS, inside);
        if (insideS < almostS) knots.push([insideS, valueAtBeat(points, inside, before)]);
      }
    if (!from) knots.push([almostS, before]);
    else if (from[0] !== beat)
      knots.push([almostS, valueAtBeat(points, indexOfValue(beatTimesS, almostS), before)]);
    // Of several points on one beat, the last one counts.
    if (points[i + 1]?.[0] !== beat) knots.push([atS, value]);
  }
  return knots;
}

/** Equal parts of a curve, and every beat inside it, where the tempo may change. */
function splitCurve(from: number, to: number): number[] {
  const parts = Array.from(
    { length: PIECES - 1 },
    (_, i) => from + ((i + 1) * (to - from)) / PIECES,
  );
  for (let beat = Math.floor(from) + 1; beat < to; beat++) parts.push(beat);
  return [...new Set(parts)].sort((a, b) => a - b);
}

/** The same lines, but from `atS` on the value is `rest`. */
export function cutKnots(knots: readonly Knot[], atS: number, rest: number): Knot[] {
  const almostS = atS - STEP_S;
  const kept = knots.filter(([knotS]) => knotS < almostS);
  return [...kept, [almostS, valueAtTime(knots, almostS, rest)], [atS, rest]];
}

/**
 * The same lines for a parameter that others move until `freeAtS`. What had to be reached by then is reached 5 ms later,
 * as two values at one time are a jump, and a jump clicks.
 */
export function waitKnots([first, ...rest]: readonly Knot[], freeAtS: number): Knot[] {
  if (!first) return [];
  return [
    [Math.max(first[0], freeAtS), first[1]],
    ...rest.map(([atS, value]): Knot => [Math.max(atS, freeAtS + STEP_S), value]),
  ];
}

function valueAtTime(knots: readonly Knot[], timeS: number, before: number): number {
  if (timeS < (knots[0]?.[0] ?? Infinity)) return before;
  const times = knots.map(([atS]) => atS);
  const values = knots.map(([, value]) => value);
  return valueAtIndex(values, indexOfValue(times, timeS));
}

/** Schedules the lines. The first knot has to continue what the parameter was doing. */
export function follow(param: AudioParam, knots: readonly Knot[]): void {
  const [first, ...rest] = knots;
  if (!first) return;
  param.setValueAtTime(first[1], first[0]);
  for (const [atS, value] of rest) param.linearRampToValueAtTime(value, atS);
}

/** Takes back what `follow` scheduled, before it begins. `endedAtS` is where the lines before it end. */
export function unfollow(
  param: AudioParam,
  [first]: readonly Knot[],
  endedAtS: number | undefined,
): void {
  if (!first) return;
  param.cancelScheduledValues(first[0]);
  // The last of those lines went with it.
  if (endedAtS === first[0]) param.linearRampToValueAtTime(first[1], first[0]);
}

/** Starts to move now, quickly and without a corner, from wherever the parameter is. */
export function glide(
  param: AudioParam,
  target: number,
  nowS: number,
  timeConstantS: number,
): void {
  param.cancelScheduledValues(nowS);
  param.setTargetAtTime(target, nowS, timeConstantS);
}

/** Starts to move now and is exactly there at `byS`. */
export function settle(param: AudioParam, target: number, nowS: number, byS: number): void {
  // After eight time constants 0.03 % is left, a step nobody hears.
  glide(param, target, nowS, Math.max(0.001, (byS - nowS) / 8));
  param.setValueAtTime(target, byS);
}
