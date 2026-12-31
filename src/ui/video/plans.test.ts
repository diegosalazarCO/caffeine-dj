import { describe, expect, it } from 'vitest';
import { joinOf, LAYOUTS, planOf } from './plans.ts';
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
        const long = score!.aheadS * score!.perS;
        const { now, future } = score!;
        const edge = { x: now.x + future.x * long, y: now.y + future.y * long };
        expect(score!.aheadS).toBe(2 * BAR_S);
        expect(future.x ? edge.x : edge.y).toBeCloseTo(future.x ? size.width : 0);
      }
  });

  it('puts the body on the left of a wide picture and the score on the right, with now between them', () => {
    const { figure, score } = planOf('body', WIDE, BAR_S);
    expect(figure!.x + figure!.width).toBeLessThanOrEqual(score!.now.x);
    expect(figure!.width).toBeGreaterThan(0.4 * WIDE.width);
    expect(score).toMatchObject({ future: { x: 1, y: 0 } });
    expect(score!.across.y).toBeLessThan(0);
  });

  it('puts the body below in an upright picture, and lets the notes fall from above with the low ones on the left', () => {
    const { figure, score } = planOf('body', UPRIGHT, BAR_S);
    expect(figure!.y).toBeGreaterThanOrEqual(score!.now.y);
    expect(score).toMatchObject({ future: { x: 0, y: -1 } });
    expect(score!.across.x).toBeGreaterThan(0.9 * UPRIGHT.width);
  });

  it('leaves room for the words above a figure that is alone in an upright picture, and none in a wide one', () => {
    const upright = planOf('figure', UPRIGHT, BAR_S).figure!;
    expect(upright.y).toBeGreaterThan(0.17 * UPRIGHT.height);
    expect(upright.y + upright.height).toBeLessThan(UPRIGHT.height);
    const wide = planOf('figure', WIDE, BAR_S).figure!;
    expect(wide.y).toBeLessThan(0.05 * WIDE.height);
  });

  it('lets a line bend into the body for a beat after now, and keeps nothing of it that is older', () => {
    for (const size of [WIDE, UPRIGHT]) {
      const { score } = planOf('body', size, BAR_S, BAR_S / 4);
      expect(score!.joinS).toBe(BAR_S / 4);
      expect(score!.behindS).toBe(score!.joinS);
    }
    expect(planOf('body', WIDE, BAR_S).score!.joinS).toBe(BAR_S / 4);
  });

  it.each([
    { bpm: 122.5, beats: 1 },
    { bpm: 120, beats: 1 },
    { bpm: 60, beats: 0.5 },
    { bpm: 85, beats: 0.5 },
    { bpm: 100, beats: 1 },
    { bpm: 180, beats: 1 },
    { bpm: 200, beats: 2 },
  ])(
    'makes that way $beats of a beat at $bpm BPM, so that it is short and still ends on a beat',
    (song) => {
      const beatS = 60 / song.bpm;
      expect(joinOf(beatS, 8 * beatS)).toBeCloseTo(song.beats * beatS, 9);
      expect(joinOf(beatS, 8 * beatS)).toBeGreaterThan(0.3);
      expect(joinOf(beatS, 8 * beatS)).toBeLessThan(0.65);
    },
  );

  it('puts now at six tenths of the score alone, and the past as far as the edge', () => {
    const wide = planOf('score', WIDE, BAR_S);
    expect(wide.figure).toBeNull();
    expect(wide.score).toMatchObject({ joinS: 0 });
    expect(wide.score!.now.x).toBeCloseTo(0.6 * WIDE.width);
    expect(wide.score!.behindS * wide.score!.perS).toBeCloseTo(wide.score!.now.x);
    const upright = planOf('score', UPRIGHT, BAR_S).score!;
    expect(upright.now.y).toBeCloseTo(0.6 * UPRIGHT.height);
    expect(upright.behindS * upright.perS).toBeCloseTo(UPRIGHT.height - upright.now.y);
  });

  it('makes what is to come pale with a mask that begins at now, and the figure alone has none', () => {
    for (const layout of ['body', 'score'] as const) {
      const { fade, score } = planOf(layout, WIDE, BAR_S);
      const at = (100 * score!.now.x) / WIDE.width;
      expect(fade).toContain(`#000 ${at}%, rgb(0 0 0 / 0.62) ${at}%`);
      const upright = planOf(layout, UPRIGHT, BAR_S);
      const from = 100 * (1 - upright.score!.now.y / UPRIGHT.height);
      expect(upright.fade).toContain(`#000 ${from}%, rgb(0 0 0 / 0.62) ${from}%`);
    }
    expect(planOf('body', WIDE, BAR_S).fade).not.toContain('transparent');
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
  });

  it('draws as thick in a small picture as in a large one, for its size', () => {
    expect(planOf('score', WIDE, BAR_S).score!.unit).toBe(1);
    expect(planOf('score', { width: 640, height: 360 }, BAR_S).score!.unit).toBeCloseTo(1 / 3);
  });
});
