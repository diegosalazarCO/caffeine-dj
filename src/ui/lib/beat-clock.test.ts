import { describe, expect, it } from 'vitest';
import { seededRandom } from '../../core/fake-tracks.ts';
import { beatNow, lookAgain, type BeatClock } from './beat-clock.ts';

/** Looks at a song ten times a second, a little early or late, and says how far off the clock ever is. */
function follow(
  beatAt: (ms: number) => number,
  { guess, fromMs }: { guess: number; fromMs: number },
) {
  const random = seededRandom(3);
  let clock: BeatClock | null = null;
  let [worst, backwards, before] = [0, 0, -Infinity];
  for (let lookMs = 0; lookMs < 30_000; lookMs += 100) {
    const atMs = lookMs + 16 * random();
    // The sound card counts in steps, so what it says is up to 10 ms old.
    clock = lookAgain(clock, beatAt(atMs - 10 * random()), atMs, guess);
    for (let ms = atMs; ms < lookMs + 100; ms += 16.7) {
      const beat = beatNow(clock, ms);
      if (ms > fromMs) worst = Math.max(worst, Math.abs(beat - beatAt(ms)));
      backwards = Math.max(backwards, before - beat);
      before = beat;
    }
  }
  return { worst, backwards };
}

describe('the beat between two looks', () => {
  it('stays within a 30th of a beat of a steady song, and hardly ever goes back', () => {
    const { worst, backwards } = follow((ms) => (ms * 124) / 60_000, { guess: 124, fromMs: 0 });
    expect(worst).toBeLessThan(1 / 30);
    expect(backwards).toBeLessThan(1 / 100);
  });

  it('learns how fast a song goes from a guess that is far off', () => {
    const { worst } = follow((ms) => (ms * 92) / 60_000, { guess: 128, fromMs: 6000 });
    expect(worst).toBeLessThan(1 / 25);
  });

  it('follows a drummer who speeds up and slows down', () => {
    const played = (ms: number) => (ms * 110) / 60_000 + 0.5 * Math.sin(ms / 4000);
    expect(follow(played, { guess: 110, fromMs: 2000 }).worst).toBeLessThan(1 / 15);
  });
});

it('jumps with a loop instead of running after it', () => {
  const clock = lookAgain(null, 64, 0, 120);
  expect(lookAgain(clock, 32.2, 100, 120).beat).toBe(32.2);
});

it('begins anew after a pause', () => {
  const clock = lookAgain(null, 8, 0, 120);
  expect(lookAgain(clock, 8.1, 60_000, 90)).toEqual({
    beat: 8.1,
    atMs: 60_000,
    speed: 90 / 60_000,
  });
});

it('takes no harm from two looks in one moment', () => {
  const clock = lookAgain(null, 8, 500, 120);
  expect(lookAgain(clock, 8, 500, 120)).toBe(clock);
});

it('learns no wrong speed from taps, which bring a second look a moment later', () => {
  // The sound card counts in steps, so the second look may still see the beat of the first.
  let clock = lookAgain(null, 0, 0, 120);
  for (let ms = 100; ms <= 800; ms += 100) {
    clock = lookAgain(clock, ms / 500, ms, 120);
    clock = lookAgain(clock, ms / 500, ms + 3, 120);
  }
  // Half a second later it is still within a hundredth of a beat.
  expect(Math.abs(beatNow(clock, 1300) - 2.6)).toBeLessThan(0.01);
});
