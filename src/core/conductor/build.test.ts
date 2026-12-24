import { expect, it } from 'vitest';
import { valueAtBeat } from '../plan.ts';
import { buildPlan } from './build.ts';

/** 16 beats of the fast room of the live Remixer, from the third second on. */
const beatTimesS = Array.from({ length: 17 }, (_, beat) => 3 + beat * 0.432);

it('tightens the roll every four beats while the bass goes, from its first beat to its end', () => {
  const plan = buildPlan(beatTimesS, 10.5, 'straight');
  expect(plan).toMatchObject({ startS: 3, endS: 10.5, beatTimesS });
  expect(plan.lanes.roll).toEqual([
    [0, 1, 'step'],
    [4, 1 / 2, 'step'],
    [8, 1 / 4, 'step'],
    [12, 1 / 8, 'step'],
  ]);
  const hpf = (beat: number) => valueAtBeat(plan.lanes.hpf!, beat, 20);
  expect(hpf(0)).toBe(20);
  expect(hpf(8)).toBeCloseTo(Math.sqrt(20 * 800), 6);
  expect(hpf(16)).toBe(800);
});

it('rolls in thirds for music that swings', () => {
  const { roll } = buildPlan(beatTimesS, 10.5, 'triplet').lanes;
  expect(roll!.map(([, length]) => length)).toEqual([1, 1 / 3, 1 / 6, 1 / 6]);
});
