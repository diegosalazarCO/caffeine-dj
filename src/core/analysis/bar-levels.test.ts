import { expect, it } from 'vitest';
import { steadyTrack } from '../fake-tracks.ts';
import { barLevels } from './bar-levels.ts';
import { ANALYSIS_RATE } from './hearing.ts';

/** One bar of 2 seconds for each tone. */
function levelsOf(tones: readonly (readonly [hz: number, gain: number])[]) {
  const frames = 2 * ANALYSIS_RATE;
  const mono = Float32Array.from({ length: tones.length * frames }, (_, i) => {
    const [hz, gain] = tones[Math.floor(i / frames)]!;
    return gain * Math.sin((2 * Math.PI * hz * i) / ANALYSIS_RATE);
  });
  return barLevels(mono, steadyTrack(120, { bars: tones.length }));
}

it('hears every bar in its band, in decibels against the whole song', () => {
  const gains = [0.5, 0.5, 0.5, 0.25, 0.005, 0.005, 0, 0];
  const { low, mid, high } = levelsOf(gains.map((gain) => [1000, gain]));
  // The last ones are so quiet that they do not count for the loudness of the song.
  expect(mid.slice(0, 4)).toEqual([1, 1, 1, -5]);
  // A bar also hears the edge of the one before.
  expect([mid[5], mid[7]]).toEqual([-39, -60]);
  expect(Math.max(...low, ...high)).toBeLessThan(-10);
});

it('weighs the bands like a loudness meter', () => {
  const { low, mid, high } = levelsOf([
    [50, 0.5],
    [1000, 0.5],
    [8000, 0.5],
  ]);
  // From ITU-R BS.1770, give or take what whole decibels lose.
  expect(Math.abs(low[0]! - mid[1]! + 4.6)).toBeLessThanOrEqual(1);
  expect(Math.abs(high[2]! - mid[1]! - 3.3)).toBeLessThanOrEqual(1);
});
