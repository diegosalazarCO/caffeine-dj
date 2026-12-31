import { describe, expect, it } from 'vitest';
import { CROSSED_LEGS } from './crossed-legs.ts';
import { STILL, type Movement } from './dance.ts';
import { Figure } from './figure.ts';
import { FIGURES } from './figures.ts';
import { ONE_LEG } from './one-leg.ts';
import { CABLES, PARTS, PIECE, POINT, STYLE, type Scene } from './scene.ts';
import { KNEE } from './shape.ts';
import {
  danceAt,
  extentOf,
  isBroken,
  laidIn,
  MAC,
  marksOf,
  outlineOf,
  PHONE,
  placeIn,
  play,
  pointsOf,
  SILENCE,
  Strikes,
  strongIn,
} from './testing.ts';

/** How alike two courses are, from -1 to 1. */
function likeness(one: readonly number[], other: readonly number[]): number {
  const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / list.length;
  const [a, b] = [one, other].map((list) => list.map((value) => value - mean(list))) as [
    number[],
    number[],
  ];
  const times = (x: number[], y: number[]) => x.reduce((sum, value, i) => sum + value * y[i]!, 0);
  return times(a, b) / Math.sqrt(times(a, a) * times(b, b));
}

describe('without a sound', () => {
  it('goes with the wave of the song, as the leg always did', () => {
    const [waving, turning] = [new Figure(MAC), new Figure(MAC)];
    const [front] = outlineOf(waving.scene) as [number];
    const at = Math.round(KNEE * pointsOf(waving.scene, front).length);
    const [seen, wave]: [number[], number[]] = [[], []];
    for (let nowS = 0; nowS < 8; nowS += 0.05) {
      const movement = danceAt(2 * nowS);
      waving.move(movement, SILENCE, 0.05);
      turning.move({ ...movement, live: null }, SILENCE, 0.05);
      const [knee, still] = [waving, turning].map(({ scene }) => pointsOf(scene, front)[at]!);
      seen.push(still!.x - knee!.x);
      wave.push(movement.live!.prepare([KNEE])(0)(0)[0]);
    }
    expect(likeness(seen, wave)).toBeGreaterThan(0.95);
    expect(extentOf(seen).to).toBeGreaterThan(3);
  });

  it.each([ONE_LEG, CROSSED_LEGS])('draws only real numbers, whatever happens', (design) => {
    const figure = new Figure(PHONE, design);
    const movements: Movement[] = [
      ...[STILL, { ...STILL, energy: 1 }, danceAt(3.3), { ...danceAt(4), mixed: 0.5 }],
      { ...danceAt(5), next: danceAt(5, 'saints').live, mixed: 0.7 },
      { ...danceAt(6), next: danceAt(6, 'saints').live, mixed: 1 },
    ];
    for (const movement of movements)
      for (const dtS of [0, 1 / 60, 5]) {
        figure.move(movement, SILENCE, dtS);
        expect(figure.scene.points.every(Number.isFinite)).toBe(true);
        expect(figure.scene.styles.every(Number.isFinite)).toBe(true);
      }
  });
});

describe('a strike', () => {
  const STRIKE_S = 0.5;
  /** When the outline comes to be half as wide open as it will be, at the thigh and at the foot. */
  function opensAt(): { thighS: number; footS: number; widest: number } {
    const figure = new Figure(MAC);
    const [front] = outlineOf(figure.scene) as [number];
    const rest = figure.scene.styles[front * STYLE + 1]!;
    const course: { nowS: number; thigh: number; foot: number }[] = [];
    play(figure, new Strikes(STRIKE_S), 2 * STRIKE_S + 0.45, (nowS) => {
      const points = pointsOf(figure.scene, front);
      const wide = (share: number) => points[Math.round(share * (points.length - 1))]!.half / rest;
      course.push({ nowS, thigh: wide(0.03), foot: wide(0.85) });
    });
    const second = course.filter(({ nowS }) => nowS > 2 * STRIKE_S - 0.02);
    // The foot may still be open from the strike before, so it counts when it opens again.
    const half = (values: number[]) => {
      const { from, to } = extentOf(values);
      const isOpen = values.map((value) => value >= (from + to) / 2);
      const at = isOpen.findIndex((open, i) => i > 0 && open && !isOpen[i - 1]);
      return second[at]!.nowS - 2 * STRIKE_S;
    };
    return {
      thighS: half(second.map(({ thigh }) => thigh)),
      footS: half(second.map(({ foot }) => foot)),
      widest: extentOf(course.map(({ thigh }) => thigh)).to,
    };
  }

  it('opens the thigh at once and the foot almost half a second later', () => {
    const { thighS, footS, widest } = opensAt();
    expect(thighS).toBeLessThanOrEqual(0.07);
    expect(footS - thighS).toBeGreaterThan(0.33);
    expect(footS - thighS).toBeLessThan(0.5);
    expect(widest).toBeGreaterThan(2.5);
  });

  it('makes ropes and the sleeve no wider than half as much again', () => {
    const figure = new Figure(MAC);
    const { styles } = figure.scene;
    const woven = [CABLES.rope, CABLES.braid] as number[];
    play(figure, new Strikes(0.5), 2, () => {
      for (let i = 0; i < styles.length / STYLE; i++) {
        if (!woven.includes(styles[i * STYLE]!)) continue;
        const widest = extentOf(pointsOf(figure.scene, i).map(({ half }) => half)).to;
        expect(widest).toBeLessThanOrEqual(1.501 * styles[i * STYLE + 1]!);
      }
    });
  });

  it('of the cymbals lifts fine wires out of the outline, which itself stays', () => {
    const [silent, ringing] = [new Figure(MAC), new Figure(MAC)];
    const cymbals = new Strikes(0.5);
    const ears = {
      level: (voice: number, agoS: number) => (voice >= 9 ? cymbals.level(voice, agoS) : 0),
      thrill: () => 1,
    };
    let [furthest, moved] = [0, 0];
    for (let nowS = 0; nowS < 1.5; nowS += 1 / 60) {
      cymbals.nowS = nowS;
      silent.move(danceAt(2 * nowS), SILENCE, 1 / 60);
      ringing.move(danceAt(2 * nowS), ears, 1 / 60);
      const before = marksOf(silent.scene);
      // Without the lines that are thrown off, which only show now.
      const drawn = new Set(before.map(({ style }) => style));
      const now = marksOf(ringing.scene).filter(({ style }) => drawn.has(style));
      const inShin = ({ y }: { y: number }) => y > 0.5 * MAC.height && y < 0.7 * MAC.height;
      const leftOf = (marks: typeof now) => extentOf(marks.filter(inShin).map(({ x }) => x)).from;
      furthest = Math.max(furthest, leftOf(before) - leftOf(now));
      for (const front of outlineOf(ringing.scene)) {
        // Down to the foot, as a toe answers the cymbals too.
        const [a, b] = [silent, ringing].map(({ scene }) => pointsOf(scene, front).slice(0, -10));
        moved = Math.max(moved, extentOf(a!.map(({ x }, i) => Math.abs(x - b![i]!.x))).to);
      }
    }
    expect(furthest).toBeGreaterThan(8);
    expect(moved).toBeLessThan(0.01);
  });

  it('moves nothing at once when the song becomes loud while it is still on the leg', () => {
    const [silent, loud] = [new Figure(MAC), new Figure(MAC)];
    const [LOUD_S, FASTER] = [1.08, 12];
    const strikes = new Strikes(0.25);
    const ears = {
      level: (voice: number, agoS: number) => strikes.level(voice, agoS),
      thrill: () => (strikes.nowS < LOUD_S ? 0.5 : 1),
    };
    const { points, styles } = loud.scene;
    const plugs = Math.min(
      ...Array.from(loud.scene.pieces).filter(
        (_, i, pieces) => i % PIECE === 0 && styles[pieces[i + 1]! * STYLE]! >= PARTS.jack,
      ),
    );
    /** How far each point of a cable is from where it was before. */
    const step = ({ points }: Scene, before: Float32Array, at: number) =>
      Math.hypot(points[at]! - before[at]!, points[at + 1]! - before[at + 1]!);
    let fastest = 0;
    for (let nowS = 0; nowS < 2; nowS += 1 / 60) {
      strikes.nowS = nowS;
      const before = [silent, loud].map(({ scene }) => scene.points.slice());
      silent.move(danceAt(2 * nowS), SILENCE, 1 / 60);
      loud.move(danceAt(2 * nowS), ears, 1 / 60);
      if (nowS < 1) continue;
      for (let at = 0; at < plugs * POINT; at += POINT) {
        // Lines that cannot be seen may be anywhere.
        if (points[at + 2]! < 0.1 || before[1]![at + 2]! < 0.1) continue;
        const faster = step(loud.scene, before[1]!, at) - step(silent.scene, before[0]!, at);
        fastest = Math.max(fastest, faster);
      }
    }
    expect(fastest).toBeLessThan(FASTER);
  });

  it('keeps a strong line whole on both sides', () => {
    const figure = new Figure(MAC);
    play(figure, new Strikes(0.4), 2, () => {
      for (const style of outlineOf(figure.scene)) {
        expect(isBroken(figure.scene, style)).toBe(false);
        const rest = figure.scene.styles[style * STYLE + 1]!;
        // Only the slim ankle is finer.
        const { from } = extentOf(pointsOf(figure.scene, style).map(({ half }) => half));
        expect(from).toBeGreaterThan(0.6 * rest);
      }
    });
  });
});

describe.each(FIGURES)('every strong cable of $label', ({ design }) => {
  it('opens with the sound', () => {
    const figure = new Figure(MAC, design);
    const strong = laidIn(figure).flatMap(strongIn);
    const widthsNow = () =>
      strong.map((cable) =>
        Array.from({ length: cable.count }, (_, i) => placeIn(figure.scene, cable, i).half),
      );
    const atRest = widthsNow();
    const widest = strong.map(() => 0);
    play(figure, new Strikes(0.5), 2, () =>
      widthsNow().forEach((widths, which) => {
        const shares = widths.map((half, i) => half / Math.max(0.3, atRest[which]![i]!));
        widest[which] = Math.max(widest[which]!, ...shares);
      }),
    );
    strong.forEach(({ spec }, i) => expect(widest[i], spec.way).toBeGreaterThan(1.5));
  });

  it('goes with the wave of the song, also without a sound', () => {
    const [waving, still] = [new Figure(MAC, design), new Figure(MAC, design)];
    const strong = laidIn(waving).flatMap(strongIn);
    const furthest = new Map(strong.map((cable) => [cable, 0]));
    for (let nowS = 0; nowS < 4; nowS += 0.05) {
      waving.move(danceAt(2 * nowS), SILENCE, 0.05);
      still.move({ ...danceAt(2 * nowS), live: null }, SILENCE, 0.05);
      for (const cable of strong)
        for (let i = 0; i < cable.count; i++) {
          const [a, b] = [waving, still].map(({ scene }) => placeIn(scene, cable, i));
          const far = Math.hypot(a!.x - b!.x, a!.y - b!.y);
          furthest.set(cable, Math.max(furthest.get(cable)!, far));
        }
    }
    for (const [{ spec }, far] of furthest) expect(far, spec.way).toBeGreaterThan(1.5);
  });
});

describe('at every speed of the screen', () => {
  const MIX = (nowS: number) => ({
    ...danceAt(2 * nowS),
    ...{ next: danceAt(2 * nowS, 'saints').live, mixed: Math.min(1, nowS / 4) },
  });

  it.each([
    ['a song', undefined],
    ['a mix', MIX],
  ])('shows the same picture in %s', (_, movementAt) => {
    const figures = [30, 60, 120].map((perSecond) => {
      const figure = new Figure(PHONE);
      play(figure, new Strikes(0.5), 2.6, () => {}, { perSecond, movementAt });
      return figure.scene;
    });
    const [slow, usual, fast] = figures as [Scene, Scene, Scene];
    for (const { points } of [slow, fast]) {
      let furthest = 0;
      for (let i = 0; i < points.length; i++)
        furthest = Math.max(furthest, Math.abs(points[i]! - usual.points[i]!));
      expect(furthest).toBeLessThan(1);
    }
  });
});

describe('when the music stops', () => {
  const paused: Movement = { ...STILL, turn: danceAt(6).turn };

  it('comes to rest within a second and a half, and then nothing changes', () => {
    for (const [room, design] of [
      [PHONE, ONE_LEG],
      [MAC, ONE_LEG],
      [MAC, CROSSED_LEGS],
    ] as const) {
      const figure = new Figure(room, design);
      const { points, styles } = figure.scene;
      expect(figure.atRest).toBe(true);
      play(figure, new Strikes(0.5), 3);
      expect(figure.atRest).toBe(false);
      play(figure, null, 1.5, () => {}, { movementAt: () => paused });
      expect(figure.atRest).toBe(true);
      const [before, look] = [points.slice(), styles.slice()];
      play(figure, null, 0.5, () => {}, { movementAt: () => paused });
      expect(points).toEqual(before);
      expect(styles).toEqual(look);
      // The painter keeps these arrays for as long as the figure lives.
      expect(figure.scene.points).toBe(points);
      expect(figure.scene.styles).toBe(styles);
    }
  });

  it.each([
    ['a phone, as Safari counts whole milliseconds', [16, 17, 17]],
    ['a slow phone', [33, 33, 34]],
    ['Chrome', [16.6, 16.7, 16.7]],
  ])('comes to rest on %s, though no two frames take the same time', (_, frames) => {
    const figure = new Figure(MAC);
    play(figure, new Strikes(0.5), 1);
    let leftMs = 2000;
    for (let i = 0; leftMs > 0; i++) {
      figure.move(paused, SILENCE, frames[i % frames.length]! / 1000);
      leftMs -= frames[i % frames.length]!;
    }
    expect(figure.atRest).toBe(true);
  });

  /** How far the ends of all cables come from where they were, without a sound, when the first picture comes so late. */
  const swings = (firstS: number) => {
    const figure = new Figure(MAC);
    const { points } = figure.scene;
    const rest = points.slice();
    let most = 0;
    let nowS = 6;
    for (const dtS of [firstS, ...Array<number>(60).fill(1 / 60)]) {
      nowS += dtS;
      figure.move(danceAt(2 * nowS), SILENCE, dtS);
      for (let at = 0; at < points.length; at += POINT)
        most = Math.max(most, Math.hypot(points[at]! - rest[at]!, points[at + 1]! - rest[at + 1]!));
    }
    return most;
  };
  /** The same after a picture of the usual length, which all three are held against. */
  let usual: number | undefined;

  it.each([0.0001, 0.0005, 0.0015])(
    'throws no loose cable when the first picture comes after %d s',
    (firstS) => {
      usual ??= swings(1 / 60);
      expect(swings(firstS)).toBeLessThan(1.1 * usual);
    },
  );

  it('dances on when it goes on', () => {
    const figure = new Figure(PHONE);
    figure.move(paused, SILENCE, 1 / 60);
    expect(figure.atRest).toBe(true);
    figure.move(danceAt(1), SILENCE, 1 / 60);
    expect(figure.atRest).toBe(false);
  });
});
