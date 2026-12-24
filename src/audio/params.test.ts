import { describe, expect, it } from 'vitest';
import { laneAt, type Plan, type Point } from '../core/plan.ts';
import { blend } from '../core/plans.ts';
import { cutKnots, laneKnots, STEP_S, waitKnots, type Knot } from './params.ts';

/** What the audio parameter does between two knots. */
function heardAt(knots: readonly Knot[], timeS: number): number {
  const after = knots.findIndex(([atS]) => atS > timeS);
  if (after === -1) return knots.at(-1)![1];
  if (after === 0) return knots[0]![1];
  const [[fromS, from], [toS, to]] = [knots[after - 1]!, knots[after]!];
  return from + ((to - from) * (timeS - fromS)) / (toS - fromS);
}

/** Beats that slow down from 0.4 to 0.7 seconds, as no computer plays them. */
const UNEVEN = Array.from({ length: 65 }, (_, i) => 10 + i * 0.4 + (i / 64) * i * 0.15);

describe('laneKnots', () => {
  it('draws every lane of a blend as the plan says, on uneven beats', () => {
    const plan: Plan = blend(16, 4);
    for (const side of ['outgoing', 'incoming'] as const)
      for (const [lane, points] of Object.entries(plan[side])) {
        const name = lane as keyof Plan['outgoing'];
        const knots = laneKnots(points, UNEVEN, laneAt(plan, side, name, -1));
        const times = knots.map(([atS]) => atS);
        expect(times).toEqual(times.toSorted((a, b) => a - b));
        const steps = points.filter(([, , curve]) => curve === 'step').map(([beat]) => beat);
        for (let beat = 0; beat < 64; beat += 0.23) {
          // A step takes its last 5 ms to get there.
          if (steps.some((at) => at > beat && at - beat < 0.02)) continue;
          const atS = UNEVEN[Math.floor(beat)]!;
          const nextS = UNEVEN[Math.floor(beat) + 1]!;
          const heard = heardAt(knots, atS + (beat % 1) * (nextS - atS));
          const range = name === 'hpf' ? 1000 : name === 'fader' ? 1 : 26;
          expect(Math.abs(heard - laneAt(plan, side, name, beat)) / range).toBeLessThan(0.001);
        }
      }
  });

  it('arrives at a sudden change exactly on the beat, from 5 ms before', () => {
    const points: Point[] = [
      [0, 1, 'step'],
      [2, 0, 'step'],
    ];
    expect(laneKnots(points, [10, 11, 12], 0.5)).toEqual([
      [10 - STEP_S, 0.5],
      [10, 1],
      [12 - STEP_S, 1],
      [12, 0],
    ]);
  });

  it('lets the last of several points on a beat win', () => {
    const points: Point[] = [
      [0, 1, 'step'],
      [1, 0.2, 'linear'],
      [1, 1, 'step'],
    ];
    const knots = laneKnots(points, [10, 11], 1);
    expect(knots.at(-1)).toEqual([11, 1]);
    expect(knots.at(-2)![0]).toBeCloseTo(11 - STEP_S);
    expect(knots.at(-2)![1]).toBeCloseTo(0.2, 1);
  });
});

describe('waitKnots', () => {
  const thrown: Knot[] = [
    [10 - STEP_S, 0],
    [10, 0.6],
    [11 - STEP_S, 0.6],
    [11, 0],
  ];

  it('moves in 5 ms and not at once where another move has just ended', () => {
    expect(waitKnots(thrown, 10)).toEqual([[10, 0], [10 + STEP_S, 0.6], ...thrown.slice(2)]);
    for (const freeAtS of [10 - STEP_S / 2, 10, 10.5, 12]) {
      const times = waitKnots(thrown, freeAtS).map(([atS]) => atS);
      expect(times[0]).toBe(freeAtS);
      expect(times[1]! - freeAtS).toBeCloseTo(STEP_S, 9);
    }
  });

  it('changes nothing where there is time enough', () => {
    expect(waitKnots(thrown, 0)).toEqual(thrown);
    expect(waitKnots([], 5)).toEqual([]);
  });
});

describe('cutKnots', () => {
  const rise: Knot[] = [
    [10, 0],
    [20, 100],
  ];

  it('keeps the line until 5 ms before the cut, then rests', () => {
    const cut = cutKnots(rise, 15, 7);
    expect(heardAt(cut, 12)).toBeCloseTo(20);
    expect(cut.at(-2)![0]).toBeCloseTo(15 - STEP_S);
    expect(cut.at(-2)![1]).toBeCloseTo(50, 0);
    expect(cut.at(-1)).toEqual([15, 7]);
  });

  it('rests from the start when nothing had begun', () => {
    expect(cutKnots(rise, 9, 7).map(([, value]) => value)).toEqual([7, 7]);
  });
});
