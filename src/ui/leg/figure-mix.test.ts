import { describe, expect, it } from 'vitest';
import { Figure } from './figure.ts';
import { FIGURES } from './figures.ts';
import { PARTS, PIECE, POINT, STYLE, type Scene } from './scene.ts';
import {
  danceAt,
  EDGE_ROOMS,
  extentOf,
  isBroken,
  laidIn,
  MAC,
  marksOf,
  outlineOf,
  PHONE,
  play,
  pointsOf,
  SILENCE,
  Strikes,
  strongOf,
} from './testing.ts';

describe('a mix', () => {
  const MIX_S = 8;
  const movementAt = (nowS: number) => ({
    ...danceAt(2 * nowS),
    ...{ next: danceAt(2 * nowS, 'saints').live, mixed: Math.min(1, nowS / MIX_S) },
  });

  it.each(FIGURES)('pulls out one cable of $label after another', ({ design }) => {
    const figure = new Figure(MAC, design);
    const { scene } = figure;
    const strong = strongOf(scene);
    const outlines = laidIn(figure).map((cables, leg) =>
      design.limbs[leg]!.outline.map((spec) => cables.find((cable) => cable.spec === spec)!.id),
    );
    const began = new Map<number, number>();
    play(
      figure,
      new Strikes(0.5),
      MIX_S,
      (nowS) => {
        const broken = strong.filter((style) => isBroken(scene, style));
        for (const style of broken) if (!began.has(style)) began.set(style, nowS);
        // Never both sides of a leg at once.
        for (const outline of outlines)
          expect(outline.filter((style) => broken.includes(style)).length).toBeLessThan(2);
      },
      { movementAt },
    );
    const starts = [...began.values()];
    expect(starts).toHaveLength(strong.length);
    // One begins after the other, over the whole mix.
    expect(new Set(starts).size).toBe(starts.length);
    expect(Math.min(...starts)).toBeLessThan(0.1 * MIX_S);
    expect(Math.max(...starts)).toBeGreaterThan(0.7 * MIX_S);
  });

  it('leaves the one leg whole at every height', () => {
    const figure = new Figure(MAC);
    const { scene } = figure;
    const strong = strongOf(scene);
    play(
      figure,
      new Strikes(0.5),
      MIX_S,
      () => {
        // On each side of the leg one strong line is whole at every height.
        const whole = marksOf(scene).filter(
          ({ style }) => strong.includes(style) && !isBroken(scene, style),
        );
        for (let y = 0.15 * MAC.height; y < 0.8 * MAC.height; y += 60) {
          const near = whole.filter((mark) => Math.abs(mark.y - y) < 20).map(({ x }) => x);
          const { from, to } = extentOf(near);
          expect(to - from).toBeGreaterThan(40);
        }
      },
      { movementAt },
    );
  });

  it('breaks loose cables only on the leg, or their ends would float in the air', () => {
    const figure = new Figure(MAC);
    const { scene } = figure;
    const { styles } = scene;
    const strong = strongOf(scene);
    const look = () => {
      const edges = strong.flatMap((style) => pointsOf(scene, style));
      for (let style = 0; style < styles.length / STYLE; style++) {
        if (styles[style * STYLE]! >= PARTS.jack || !isBroken(scene, style)) continue;
        const [from, to] = [styles[style * STYLE + 5]!, styles[style * STYLE + 6]!];
        for (const { x, y, along } of pointsOf(scene, style)) {
          if (along < from || along > to) continue;
          const beside = edges.filter((edge) => Math.abs(edge.y - y) < 20).map((edge) => edge.x);
          expect(x).toBeLessThan(extentOf(beside).to + 25);
        }
      }
    };
    play(figure, new Strikes(0.5), MIX_S, look, { movementAt });
  });

  /** How many plugs and sockets can be seen. */
  const plugsIn = (scene: Scene) => {
    const kindOf = (style: number) => scene.styles[style * STYLE]!;
    return new Set(
      marksOf(scene).flatMap(({ style }) => (kindOf(style) >= PARTS.jack ? [style] : [])),
    ).size;
  };

  it('shows a plug at every break of a strong cable, and none without a mix', () => {
    const figure = new Figure(MAC);
    const { scene } = figure;
    const always = plugsIn(scene);
    play(figure, new Strikes(0.5), 0.6 * MIX_S, () => {}, { movementAt });
    const broken = strongOf(scene).filter((style) => isBroken(scene, style));
    expect(plugsIn(scene) - always).toBeGreaterThanOrEqual(2 * broken.length);
    expect(broken.length).toBeGreaterThan(0);
  });

  it.each(FIGURES)('has more plugs than breaks in the strong cables of $label', ({ design }) => {
    const figure = new Figure(MAC, design);
    const { scene } = figure;
    const always = plugsIn(scene);
    let [breaks, plugs] = [0, 0];
    const look = (nowS: number) => {
      if (Math.round(nowS * 60) % 6) return;
      breaks += strongOf(scene).filter((style) => isBroken(scene, style)).length;
      plugs += plugsIn(scene) - always;
    };
    play(figure, new Strikes(0.5), MIX_S, look, { movementAt });
    // Two for each, but one of them may be in the toe already, or not yet out of its cable.
    expect(breaks).toBeGreaterThan(50);
    expect(plugs / breaks).toBeGreaterThan(1);
  });

  it.each(EDGE_ROOMS)('cuts no plug off at the edge of what is painted, on $on', (room) => {
    const figure = new Figure(room);
    const { scene } = figure;
    const { x, y, width, height } = scene.box;
    let [left, right, bottom] = [Infinity, -Infinity, -Infinity];
    const look = () => {
      for (const mark of marksOf(scene)) {
        left = Math.min(left, mark.x - mark.half);
        right = Math.max(right, mark.x + mark.half);
        bottom = Math.max(bottom, mark.y + mark.half);
      }
    };
    // As long as a mix may be, as the leg is in another position each time that a plug runs round the heel.
    const slowly = (nowS: number) => ({ ...movementAt(nowS), mixed: Math.min(1, nowS / 32) });
    play(figure, new Strikes(0.5), 32, look, { movementAt: slowly, perSecond: 30 });
    expect(left).toBeGreaterThanOrEqual(x);
    expect(right).toBeLessThanOrEqual(x + width);
    expect(bottom).toBeLessThanOrEqual(y + height);
  });

  it('plugs a cable into its toe, which answers', () => {
    const [mixing, waiting] = [new Figure(MAC), new Figure(MAC)];
    /** How far the metal of the big toe has slid out of its grip, in pixels. */
    const slid = ({ scene: { points, styles, pieces } }: Figure) => {
      const at = (kind: number) =>
        Array.from(pieces).findLast(
          (_, i) => i % PIECE === 0 && styles[pieces[i + 1]! * STYLE] === kind,
        )! * POINT;
      const [grip, metal] = [at(PARTS.grip), at(PARTS.metal)];
      return Math.hypot(points[metal]! - points[grip]!, points[metal + 1]! - points[grip + 1]!);
    };
    const course: number[] = [];
    for (let nowS = 0; nowS < MIX_S; nowS += 1 / 60) {
      mixing.move(movementAt(nowS), SILENCE, 1 / 60);
      waiting.move(danceAt(2 * nowS), SILENCE, 1 / 60);
      course.push(slid(mixing));
    }
    expect(slid(waiting)).toBe(0);
    // Two cables of the mix go into that toe.
    expect(course.filter((far, i) => far > 6 && course[i - 1]! <= 6)).toHaveLength(2);
    expect(course.filter((far) => far > 1).length / 60).toBeLessThan(2 * 0.3);
  });

  it('follows the first song at its start, and the next one at its end', () => {
    const [mixing, first, last] = [new Figure(PHONE), new Figure(PHONE), new Figure(PHONE)];
    const [front] = outlineOf(mixing.scene) as [number];
    const lines = () => [mixing, first, last].map(({ scene }) => pointsOf(scene, front));
    const apart = (a: ReturnType<typeof pointsOf>, b: ReturnType<typeof pointsOf>) =>
      extentOf(a.map(({ x, y }, i) => Math.hypot(x - b[i]!.x, y - b[i]!.y))).to;
    const [before, after]: [number[], number[]] = [[], []];
    const together = (nowS: number, mixed: number, next: boolean) => {
      const movement = movementAt(nowS);
      mixing.move(
        next ? { ...movement, mixed } : { ...movement, next: null, mixed: 0 },
        SILENCE,
        1 / 60,
      );
      first.move({ ...movement, next: null, mixed: 0 }, SILENCE, 1 / 60);
      last.move({ ...movement, live: movement.next, next: null, mixed: 0 }, SILENCE, 1 / 60);
      const [now, a, b] = lines() as [
        ReturnType<typeof pointsOf>,
        ReturnType<typeof pointsOf>,
        ReturnType<typeof pointsOf>,
      ];
      return { fromFirst: apart(now, a), fromLast: apart(now, b) };
    };
    for (let i = 1; i <= 60; i++) before.push(together(i / 60, 0, false).fromFirst);
    for (let i = 61; i <= 660; i++) {
      const { fromLast } = together(i / 60, Math.min(1, (i - 60) / 480), true);
      if (i > 600) after.push(fromLast);
    }
    expect(extentOf(before).to).toBe(0);
    expect(extentOf(after).to).toBeLessThan(0.01);
  });
});
