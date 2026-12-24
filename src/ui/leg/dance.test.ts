import { describe, expect, it } from 'vitest';
import { liftAt, nodAt, rollAt, rippleOf, strengthAt, waveOf } from './dance.ts';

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

describe('a foot that hangs in the air', () => {
  const nods = moments.map((beat) => nodAt(inFour(beat)));

  it('is down on every beat, and has come up the furthest halfway to a new bar', () => {
    for (const beat of [0, 1, 2, 3, 4]) expect(nodAt(inFour(beat))).toBeCloseTo(0);
    expect(nodAt(inFour(3.5))).toBeCloseTo(1);
    expect(nodAt(inFour(1.5))).toBeGreaterThan(0.4);
    expect(nodAt(inFour(1.5))).toBeLessThan(0.8);
  });

  it('goes up and down softly, without a stop at the floor', () => {
    const steps = nods.slice(1).map((nod, i) => nod - nods[i]!);
    const changes = steps.slice(1).map((step, i) => Math.abs(step - steps[i]!));
    const each = moments[1]! - moments[0]!;
    expect(Math.max(...steps.map(Math.abs)) / each).toBeLessThan(3.2);
    expect(Math.max(...changes) / each ** 2).toBeLessThan(21);
  });

  it('swings to both sides once in a bar, and is in the middle when that begins', () => {
    expect(rollAt(inFour(0))).toBeCloseTo(0);
    expect(rollAt(inFour(1))).toBeCloseTo(1);
    expect(rollAt(inFour(3))).toBeCloseTo(-1);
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
