import { describe, expect, it } from 'vitest';
import type { Spec } from './cables.ts';
import { Figure } from './figure.ts';
import { FIGURES } from './figures.ts';
import { PARTS, STYLE, type Scene } from './scene.ts';
import {
  danceAt,
  eachMark,
  extentOf,
  laidIn,
  MAC,
  marksOf,
  PHONE,
  play,
  pointsOf,
  sharpestOf,
  Strikes,
} from './testing.ts';

/** The numbers of all cables that can be seen. */
function drawn(scene: Scene): Set<number> {
  const styles = new Set<number>();
  eachMark(scene, (_x, _y, _half, style) => {
    if (scene.styles[style * STYLE]! < PARTS.jack) styles.add(style);
  });
  return styles;
}

/** Strikes as loud as `loudness` says for each of them, in a passage with so much thrill. */
class Hits extends Strikes {
  private readonly apartS: number;
  private readonly loudness: readonly number[];
  private readonly thrills: number;

  constructor(apartS: number, loudness: readonly number[], thrills = 1) {
    super(apartS);
    this.apartS = apartS;
    this.loudness = loudness;
    this.thrills = thrills;
  }

  override thrill(): number {
    return this.thrills;
  }

  override level(voice: number, agoS: number): number {
    const which = Math.floor((this.nowS - agoS) / this.apartS);
    return (this.loudness[which] ?? 0) * super.level(voice, agoS);
  }
}

/** When lines fly beside the leg, in seconds, and how many at the most. */
function flights(ears: Strikes, seconds: number): { starts: number[]; most: number } {
  const figure = new Figure(MAC);
  const always = drawn(figure.scene);
  const starts: number[] = [];
  let [most, before] = [0, 0];
  play(figure, ears, seconds, (nowS) => {
    const now = [...drawn(figure.scene)].filter((style) => !always.has(style)).length;
    if (now > 0 && before === 0) starts.push(nowS);
    most = Math.max(most, now);
    before = now;
  });
  return { starts, most };
}

describe('Rings', () => {
  it('are not there without a hit, nor in a calm passage', () => {
    expect(flights(new Hits(0.5, [0.2, 0.2, 0.2, 0.2]), 2).most).toBe(0);
    expect(flights(new Hits(0.5, [1, 1, 1, 1], 0.6), 2).most).toBe(0);
  });

  it('are an accent: of two hits that are equally strong only the first throws lines', () => {
    const { starts, most } = flights(new Hits(0.9, [0.6, 0.6]), 1.8);
    expect(starts).toHaveLength(1);
    expect(starts[0]).toBeLessThan(0.2);
    // Four on each side of the leg.
    expect(most).toBe(8);
  });

  it('come again at once for a hit that is louder, and after a while for one that is not', () => {
    expect(flights(new Hits(0.9, [0.6, 0.9]), 1.8).starts).toHaveLength(2);
    expect(flights(new Hits(3, [0.6, 0.6]), 3.6).starts).toHaveLength(2);
  });

  it('have no corner, whatever the outline does', () => {
    for (const room of [MAC, PHONE]) {
      const figure = new Figure(room);
      const always = drawn(figure.scene);
      let sharpest = 0;
      play(figure, new Strikes(0.5), 3, () => {
        for (const style of drawn(figure.scene)) {
          if (always.has(style)) continue;
          const line = pointsOf(figure.scene, style).filter(({ half }) => half > 0.1);
          sharpest = Math.max(sharpest, sharpestOf(line));
        }
      });
      expect(sharpest).toBeLessThan(12);
    }
  });

  it.each(FIGURES)(
    'of $label begin beside the start of the edge that throws them',
    ({ design }) => {
      const legs = laidIn(new Figure(MAC, design));
      design.limbs.forEach(({ throws }, leg) => {
        const rowOf = (spec: Spec) => legs[leg]!.find((cable) => cable.spec === spec)!.rows[0];
        for (const { edge, lines } of throws)
          for (const line of lines) expect(rowOf(line), line.way).toBe(rowOf(edge));
      });
    },
  );

  it('fly out on both sides of the leg', () => {
    const figure = new Figure(MAC);
    const always = drawn(figure.scene);
    let [left, right] = [0, 0];
    play(
      figure,
      new Hits(2, [1]),
      0.5,
      () => {
        const marks = marksOf(figure.scene);
        const across = (y: number, isLeg: boolean) =>
          extentOf(
            marks
              .filter((mark) => Math.abs(mark.y - y) < 12 && always.has(mark.style) === isLeg)
              .map(({ x }) => x),
          );
        for (const y of [0.3, 0.4].map((share) => share * MAC.height)) {
          left = Math.max(left, across(y, true).from - across(y, false).from);
          right = Math.max(right, across(y, false).to - across(y, true).to);
        }
      },
      { movementAt: () => ({ ...danceAt(0), live: null }) },
    );
    expect(left).toBeGreaterThan(4);
    expect(right).toBeGreaterThan(4);
  });
});
