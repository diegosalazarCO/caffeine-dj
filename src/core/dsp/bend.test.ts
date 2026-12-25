import { expect, it } from 'vitest';
import { bend } from './bend.ts';

it('leaves alone what is below the knee, and lets nothing past the ceiling', () => {
  for (const sample of [0, 0.1, -0.4]) expect(bend(sample, 0.4, 0.8)).toBe(sample);
  expect(bend(100, 0.4, 0.8)).toBeCloseTo(0.8, 9);
  expect(bend(-100, 0.4, 0.8)).toBeCloseTo(-0.8, 9);
});

it('has no corner at the knee, and what is louder stays louder', () => {
  const step = 1e-4;
  const slope = (at: number) => (bend(at + step, 0.4, 0.8) - bend(at, 0.4, 0.8)) / step;
  expect(slope(0.4)).toBeCloseTo(1, 3);
  for (let at = 0.4; at < 1.5; at += 0.1) expect(slope(at)).toBeGreaterThan(0);
});
