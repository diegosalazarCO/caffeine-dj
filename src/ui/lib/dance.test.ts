import { describe, expect, it } from 'vitest';
import { crossingAt, liftAt, rippleOf, strengthAt, waveOf } from './dance.ts';

const inFour = (beat: number) => ({ beat, beatsPerBar: 4 });
/** Every 200th of a beat over two bars, also before the first beat of the song. */
const moments = Array.from({ length: 1600 }, (_, i) => i / 200 - 3);

describe('the wave', () => {
  it('is strongest on the first beat of a bar, and weaker between beats', () => {
    expect(strengthAt(inFour(8))).toBeCloseTo(1);
    for (const beat of [9, 10, 11]) {
      expect(strengthAt(inFour(beat))).toBeLessThan(0.6);
      expect(strengthAt(inFour(beat))).toBeGreaterThan(1.3 * strengthAt(inFour(beat + 0.7)));
    }
  });

  it('counts three in a waltz', () => {
    const strong = [0, 1, 2, 3, 4, 5, 6].filter(
      (beat) => strengthAt({ beat, beatsPerBar: 3 }) > 0.9,
    );
    expect(strong).toEqual([0, 3, 6]);
  });

  it('never jumps, and never pushes further than it may', () => {
    const wave = waveOf('rising-sun');
    for (const along of [0, 0.5, 1]) {
      const pushes = moments.map((beat) => {
        const ripple = rippleOf(wave, beat, (place) => strengthAt(inFour(beat - place)));
        return ripple.prepare([along])(0.3)(0)[0];
      });
      const steps = pushes.slice(1).map((push, i) => Math.abs(push - pushes[i]!));
      expect(Math.max(...steps)).toBeLessThan(0.08);
      expect(Math.max(...pushes.map(Math.abs))).toBeLessThanOrEqual(1);
    }
  });

  it('runs from the thigh to the toes', () => {
    const places = Array.from({ length: 101 }, (_, i) => i / 100);
    const crestAt = (phase: number) => {
      const push = rippleOf({ crests: 1, winds: 0.7 }, phase, () => 1).prepare(places)(0);
      return places.reduce((best, _, i) => (push(i)[0] > push(best)[0] ? i : best), 0) / 100;
    };
    expect(crestAt(0)).toBeCloseTo(0.25);
    expect(crestAt(0.25)).toBeCloseTo(0.5);
    expect(crestAt(0.5)).toBeCloseTo(0.75);
  });

  it('is always the same for one song, and another for the next', () => {
    expect(waveOf('toccata')).toEqual(waveOf('toccata'));
    expect(waveOf('toccata')).not.toEqual(waveOf('saints'));
  });
});

describe('the foot', () => {
  it('is on the floor on every beat, and lands from higher before a new bar', () => {
    for (const beat of [0, 1, 2, 3]) expect(liftAt(inFour(beat))).toBe(0);
    expect(liftAt(inFour(3.7))).toBeGreaterThan(1.5 * liftAt(inFour(1.7)));
  });

  it('never jumps', () => {
    const lifts = moments.map((beat) => liftAt(inFour(beat)));
    const steps = lifts.slice(1).map((lift, i) => Math.abs(lift - lifts[i]!));
    expect(Math.max(...steps)).toBeLessThan(0.06);
  });
});

it('lets more and more cables follow the next song, until all of them do', () => {
  const orders = Array.from({ length: 50 }, (_, i) => i / 49);
  const followers = (mixed: number) => orders.reduce((sum, at) => sum + crossingAt(mixed, at), 0);
  expect(followers(0)).toBe(0);
  expect(followers(1)).toBe(50);
  for (let step = 1; step <= 10; step++)
    expect(followers(step / 10)).toBeGreaterThan(followers((step - 1) / 10));
});
