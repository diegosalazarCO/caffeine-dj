import { describe, expect, it } from 'vitest';
import { Figure } from './figure.ts';
import { FIGURES } from './figures.ts';
import { ONE_LEG } from './one-leg.ts';
import { PARTS, PIECE, POINT, STYLE, type Scene } from './scene.ts';
import {
  SharedDance,
  danceAt,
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

// What a mix does at the edges of the room and of the canvas is in `mix-edges.test.ts`.
describe('a mix', () => {
  const MIX_S = 8;
  const movementAt = (nowS: number) => ({
    ...danceAt(2 * nowS),
    ...{ next: danceAt(2 * nowS, 'saints').live, mixed: Math.min(1, nowS / MIX_S) },
  });
  /** A whole mix of each figure on a Mac. All tests that only look at it share it. */
  const MIXES = new Map(
    FIGURES.map(({ design }) => [
      design,
      new SharedDance(new Figure(MAC, design), (figure, look) =>
        play(figure, new Strikes(0.5), MIX_S, look, { movementAt }),
      ),
    ]),
  );

  /** How many plugs and sockets can be seen. */
  const plugsIn = (scene: Scene) => {
    const kindOf = (style: number) => scene.styles[style * STYLE]!;
    return new Set(
      marksOf(scene).flatMap(({ style }) => (kindOf(style) >= PARTS.jack ? [style] : [])),
    ).size;
  };

  describe.each(FIGURES)('of $label', ({ design }) => {
    const mix = MIXES.get(design)!;
    const { scene } = mix.figure;
    const strong = strongOf(scene);
    const always = plugsIn(scene);

    const outlines = laidIn(mix.figure).map((cables, leg) =>
      design.limbs[leg]!.outline.map((spec) => cables.find((cable) => cable.spec === spec)!.id),
    );
    const pulled = mix.watch({ began: new Map<number, number>(), atOnce: 0 }, (notes, nowS) => {
      const broken = strong.filter((style) => isBroken(scene, style));
      for (const style of broken) if (!notes.began.has(style)) notes.began.set(style, nowS);
      for (const outline of outlines)
        notes.atOnce = Math.max(
          notes.atOnce,
          outline.filter((style) => broken.includes(style)).length,
        );
    });
    it('pulls out one cable after another', () => {
      const { began, atOnce } = pulled();
      // Never both sides of a leg at once.
      expect(atOnce).toBeLessThan(2);
      const starts = [...began.values()];
      expect(starts).toHaveLength(strong.length);
      // One begins after the other, over the whole mix.
      expect(new Set(starts).size).toBe(starts.length);
      expect(Math.min(...starts)).toBeLessThan(0.1 * MIX_S);
      expect(Math.max(...starts)).toBeGreaterThan(0.7 * MIX_S);
    });

    const counted = mix.watch({ breaks: 0, plugs: 0 }, (notes, nowS) => {
      if (Math.round(nowS * 60) % 6) return;
      notes.breaks += strong.filter((style) => isBroken(scene, style)).length;
      notes.plugs += plugsIn(scene) - always;
    });
    it('has more plugs than breaks in its strong cables', () => {
      const { breaks, plugs } = counted();
      // Two for each, but one of them may be in the toe already, or not yet out of its cable.
      expect(breaks).toBeGreaterThan(50);
      expect(plugs / breaks).toBeGreaterThan(1);
    });
  });

  describe('of the one leg', () => {
    const mix = MIXES.get(ONE_LEG)!;
    const { scene } = mix.figure;
    const { styles } = scene;
    const strong = strongOf(scene);
    const always = plugsIn(scene);

    const whole = mix.watch({ narrowest: Infinity }, (notes) => {
      // On each side of the leg one strong line is whole at every height.
      const unbroken = marksOf(scene).filter(
        ({ style }) => strong.includes(style) && !isBroken(scene, style),
      );
      for (let y = 0.15 * MAC.height; y < 0.8 * MAC.height; y += 60) {
        const near = unbroken.filter((mark) => Math.abs(mark.y - y) < 20).map(({ x }) => x);
        const { from, to } = extentOf(near);
        notes.narrowest = Math.min(notes.narrowest, to - from);
      }
    });
    it('leaves it whole at every height', () => {
      expect(whole().narrowest).toBeGreaterThan(40);
    });

    const loose = mix.watch({ furthestOff: -Infinity }, (notes) => {
      const edges = strong.flatMap((style) => pointsOf(scene, style));
      for (let style = 0; style < styles.length / STYLE; style++) {
        if (styles[style * STYLE]! >= PARTS.jack || !isBroken(scene, style)) continue;
        const [from, to] = [styles[style * STYLE + 5]!, styles[style * STYLE + 6]!];
        for (const { x, y, along } of pointsOf(scene, style)) {
          if (along < from || along > to) continue;
          const beside = edges.filter((edge) => Math.abs(edge.y - y) < 20).map((edge) => edge.x);
          notes.furthestOff = Math.max(notes.furthestOff, x - (extentOf(beside).to + 25));
        }
      }
    });
    it('breaks loose cables only on the leg, or their ends would float in the air', () => {
      expect(loose().furthestOff).toBeLessThan(0);
    });

    const partWay = mix.watch({ plugs: 0, broken: 0 }, (notes, nowS) => {
      if (Math.round(nowS * 60) !== Math.round(0.6 * MIX_S * 60)) return;
      notes.plugs = plugsIn(scene) - always;
      notes.broken = strong.filter((style) => isBroken(scene, style)).length;
    });
    it('shows a plug at every break of a strong cable, and none without a mix', () => {
      const { plugs, broken } = partWay();
      expect(plugs).toBeGreaterThanOrEqual(2 * broken);
      expect(broken).toBeGreaterThan(0);
    });
  });

  it('plugs a cable into its toe, which answers', () => {
    const [mixing, waiting] = [new Figure(MAC), new Figure(MAC)];
    /** How far the metal of the big toe has slid out of its grip, in pixels. */
    const slid = ({ scene: { points, styles, pieces } }: Figure) => {
      const at = (kind: number) => {
        // The pieces are the same for both, and never change.
        for (let i = pieces.length - PIECE; i >= 0; i -= PIECE)
          if (styles[pieces[i + 1]! * STYLE] === kind) return pieces[i]! * POINT;
        throw new Error('No such part');
      };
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
    /** How far the front of the leg that mixes is from that of another one, at the most. */
    const apartFrom = (other: Figure) => {
      const [a, b] = [mixing, other].map(({ scene }) => pointsOf(scene, front));
      return extentOf(a!.map(({ x, y }, i) => Math.hypot(x - b![i]!.x, y - b![i]!.y))).to;
    };
    const [before, after]: [number[], number[]] = [[], []];
    for (let i = 1; i <= 660; i++) {
      const movement = movementAt(i / 60);
      const alone = { ...movement, next: null, mixed: 0 };
      const mixed = Math.min(1, (i - 60) / 480);
      mixing.move(i > 60 ? { ...movement, mixed } : alone, SILENCE, 1 / 60);
      last.move({ ...alone, live: movement.next }, SILENCE, 1 / 60);
      // The one that only hears the first song is looked at in the first second, and then no more.
      if (i <= 60) {
        first.move(alone, SILENCE, 1 / 60);
        before.push(apartFrom(first));
      }
      if (i > 600) after.push(apartFrom(last));
    }
    expect(extentOf(before).to).toBe(0);
    expect(extentOf(after).to).toBeLessThan(0.01);
  });
});
