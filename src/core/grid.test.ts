import { describe, expect, it } from 'vitest';
import { playedTrack, steadyTrack } from './fake-tracks.ts';
import { seededRandom } from './lib/random.ts';
import {
  averageBpm,
  beatAtSource,
  landingBar,
  liftBarsOf,
  sourceAtBeat,
  wholeBars,
} from './grid.ts';

describe('a steady grid', () => {
  const { grid } = steadyTrack(120, { firstDownbeatS: 1.5 });

  it('places beats from the first downbeat on', () => {
    expect(sourceAtBeat(grid, 0)).toBe(1.5);
    expect(sourceAtBeat(grid, 4)).toBe(3.5);
    expect(beatAtSource(grid, 3.75)).toBe(4.5);
    expect(beatAtSource(grid, 0.5)).toBe(-2);
  });
});

it('knows where a song gets fuller, if only by its best moment', () => {
  expect(liftBarsOf({ cues: { dropBar: 24, liftBars: [8, 24] } })).toEqual([8, 24]);
  expect(liftBarsOf({ cues: { dropBar: 24 } })).toEqual([24]);
  expect(liftBarsOf({ cues: {} })).toEqual([]);
  expect(liftBarsOf({})).toEqual([]);
});

describe('a grid with a beat map', () => {
  // The drummer speeds up: beats of 0.5, 0.4 and 0.25 s.
  const { grid } = steadyTrack(120, { beatsS: [1, 1.5, 1.9, 2.15] });

  it('follows the map and interpolates between its beats', () => {
    expect([0, 1, 2, 3].map((beat) => sourceAtBeat(grid, beat))).toEqual([1, 1.5, 1.9, 2.15]);
    expect(sourceAtBeat(grid, 1.5)).toBeCloseTo(1.7, 12);
    expect(beatAtSource(grid, 1.7)).toBeCloseTo(1.5, 12);
  });

  it('carries on at the average tempo before and after it', () => {
    expect(sourceAtBeat(grid, -1)).toBe(0.5);
    expect(sourceAtBeat(grid, 5)).toBeCloseTo(3.15, 12);
    expect(beatAtSource(grid, 0.5)).toBe(-1);
    expect(beatAtSource(grid, 3.15)).toBeCloseTo(5, 12);
  });

  it('measures the tempo of one stretch', () => {
    expect(averageBpm(grid, 0, 1)).toBeCloseTo(120, 9);
    expect(averageBpm(grid, 2, 3)).toBeCloseTo(240, 9);
  });

  it('finds the way back from every position', () => {
    const played = playedTrack(118, seededRandom(1)).grid;
    for (let beat = -3; beat < 520; beat += 0.37)
      expect(beatAtSource(played, sourceAtBeat(played, beat))).toBeCloseTo(beat, 9);
  });
});

it('counts complete bars of the right metre', () => {
  expect(wholeBars(steadyTrack(120, { bars: 40 }))).toBe(40);
  expect(wholeBars(steadyTrack(120, { bars: 40.9 }))).toBe(40);
  expect(wholeBars(steadyTrack(120, { bars: 40, beatsPerBar: 3 }))).toBe(40);
  expect(wholeBars(playedTrack(97, seededRandom(2), { bars: 33 }))).toBe(33);
});

it.each([
  ['its drop', { dropBar: 16, liftBars: [16, 24] }, 16],
  [
    'the last lift up to bar 32, when the drop comes late',
    { mixInBar: 8, dropBar: 60, liftBars: [12, 24, 60] },
    24,
  ],
  ['a late drop, when nothing before it is full', { mixInBar: 60, dropBar: 60 }, 60],
  ['no moment, when only the drop comes late', { mixInBar: 8, dropBar: 60 }, undefined],
])('lands on %s', (_, cues, bar) => {
  expect(landingBar(steadyTrack(120, { bars: 120, cues }))).toBe(bar);
});
