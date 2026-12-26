import { describe, expect, it } from 'vitest';
import { LAYOUTS, planOf } from './plans.ts';
import { BAR_S } from './testing.ts';

const WIDE = { width: 1920, height: 1080 };
const UPRIGHT = { width: 1080, height: 1920 };

describe('the plan of a film', () => {
  it('names the layout with the body first, which is the one a film has unless it asks', () => {
    expect(LAYOUTS[0]).toBe('body');
  });

  it('shows two bars of what is to come, whatever the picture', () => {
    for (const size of [WIDE, UPRIGHT])
      for (const layout of ['body', 'score'] as const) {
        const { score } = planOf(layout, size, BAR_S);
        const long = (score!.aheadS - score!.joinS) * score!.perS;
        const { now, future } = score!;
        const edge = { x: now.x + future.x * long, y: now.y + future.y * long };
        expect(score!.aheadS).toBe(2 * BAR_S);
        expect(future.x ? edge.x : edge.y).toBeCloseTo(future.x ? size.width : 0);
      }
  });

  it('puts the body on the left of a wide picture and the score on the right, without a line for now', () => {
    const { figure, score } = planOf('body', WIDE, BAR_S);
    expect(figure!.x + figure!.width).toBeLessThanOrEqual(score!.now.x);
    expect(figure!.width).toBeGreaterThan(0.4 * WIDE.width);
    expect(score).toMatchObject({ hasNowLine: false, behindS: 0, future: { x: 1, y: 0 } });
    expect(score!.joinS).toBeGreaterThan(0.5);
    expect(score!.across.y).toBeLessThan(0);
  });

  it('puts the body below in an upright picture, and lets the notes fall from above with the low ones on the left', () => {
    const { figure, score } = planOf('body', UPRIGHT, BAR_S);
    expect(figure!.y).toBeGreaterThanOrEqual(score!.now.y);
    expect(score).toMatchObject({ hasNowLine: false, future: { x: 0, y: -1 } });
    expect(score!.across.x).toBeGreaterThan(0.9 * UPRIGHT.width);
  });

  it('gives the score alone a line for now at six tenths, and the past as far as the edge', () => {
    const wide = planOf('score', WIDE, BAR_S);
    expect(wide.figure).toBeNull();
    expect(wide.score).toMatchObject({ hasNowLine: true, joinS: 0 });
    expect(wide.score!.now.x).toBeCloseTo(0.6 * WIDE.width);
    expect(wide.score!.behindS * wide.score!.perS).toBeCloseTo(wide.score!.now.x);
    const upright = planOf('score', UPRIGHT, BAR_S).score!;
    expect(upright.now.y).toBeCloseTo(0.6 * UPRIGHT.height);
    expect(upright.behindS * upright.perS).toBeCloseTo(UPRIGHT.height - upright.now.y);
  });

  it('makes what is to come pale with a mask, and the figure alone has none', () => {
    expect(planOf('body', WIDE, BAR_S).fade).toContain('linear-gradient');
    expect(planOf('score', UPRIGHT, BAR_S).fade).toContain('transparent');
    expect(planOf('figure', WIDE, BAR_S)).toMatchObject({ score: null, fade: 'none' });
    expect(planOf('figure', WIDE, BAR_S).figure).toMatchObject({ width: 1920 - 2 * 32.4 });
  });

  it('has a score left for a song with very short bars, as 200 beats a minute with one beat in a bar', () => {
    for (const size of [WIDE, UPRIGHT]) {
      const { score } = planOf('body', size, 0.3);
      expect(score!.joinS).toBeGreaterThan(0);
      expect(score!.joinS).toBeLessThan(0.5 * score!.aheadS);
      expect(score!.perS).toBeGreaterThan(0);
      expect(Number.isFinite(score!.perS)).toBe(true);
    }
    expect(planOf('body', WIDE, BAR_S).score!.joinS).toBe(0.9);
  });

  it('draws as thick in a small picture as in a large one, for its size', () => {
    expect(planOf('score', WIDE, BAR_S).score!.unit).toBe(1);
    expect(planOf('score', { width: 640, height: 360 }, BAR_S).score!.unit).toBeCloseTo(1 / 3);
  });
});
