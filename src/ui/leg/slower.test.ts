// Ears may say that their time runs slower than the limb's: a note of a sheet needs a bar down a limb, where a sound
// that is heard needs half a second (`Ears.slower`). Whatever counts in real seconds must then stay as it is: how fast
// the toes follow each other, and what a picture does with the time that passed since the one before.
import { describe, expect, it } from 'vitest';
import { Figure } from './figure.ts';
import { ONE_LEG } from './one-leg.ts';
import { POINT } from './scene.ts';
import { PLACES } from './shape.ts';
import { RUN_S } from './sounds.ts';
import { danceAt, laidIn, MAC, play, Strikes, toesOf } from './testing.ts';

/** When all voices strike, once, in seconds. */
const HIT_S = 1;

/** One strike, heard in a time that runs so many times slower than the limb's. */
class Slow extends Strikes {
  readonly slower: number;

  constructor(slower: number) {
    super();
    this.slower = slower;
  }

  override level(voice: number, agoS: number): number {
    return super.level(voice, HIT_S + this.slower * agoS);
  }
}

/** The figure stands still, so that only the strike moves it. */
const standing = { movementAt: () => danceAt(0) };

/** For each toe, how long after the strike has run down the limb it is furthest from where it was, in seconds. */
function toesDown(slower: number): number[] {
  const figure = new Figure(MAC, ONE_LEG);
  const arrivesS = HIT_S + slower * RUN_S;
  let rest: { x: number; y: number }[] = [];
  const furthest = toesOf(figure.scene).map(() => ({ far: 0, afterS: 0 }));
  const look = (nowS: number) => {
    const toes = toesOf(figure.scene);
    if (Math.abs(nowS - (arrivesS - 0.1)) < 1e-9) rest = toes;
    if (nowS <= arrivesS - 0.1) return;
    toes.forEach(({ x, y }, toe) => {
      const far = Math.hypot(x - rest[toe]!.x, y - rest[toe]!.y);
      if (far > furthest[toe]!.far) furthest[toe] = { far, afterS: nowS - arrivesS };
    });
  };
  play(figure, new Slow(slower), arrivesS + 1, look, { ...standing, perSecond: 240 });
  return furthest.map(({ afterS }) => afterS);
}

/** Where the ends of the hanging cables are, every tenth of a second, in pictures that come so often. */
function hangingEnds(perSecond: number): number[][] {
  const figure = new Figure(MAC, ONE_LEG);
  const hanging = laidIn(figure)[0]!.filter(({ spec }) => spec.hangs);
  const { points } = figure.scene;
  const ends: number[][] = [];
  const look = (nowS: number) => {
    if (Math.abs(10 * nowS - Math.round(10 * nowS)) > 1e-6) return;
    ends.push(
      hanging.flatMap(({ first, count }) => {
        const at = (first + count - 1) * POINT;
        return [points[at]!, points[at + 1]!];
      }),
    );
  };
  play(figure, new Slow(4), 5, look, { ...standing, perSecond });
  return ends;
}

/**
 * When the first of the thrown lines is seen near the top of the limb and near its end, from when to when in seconds,
 * and at which shares of the way down the limb these two places are.
 */
function thrownSeen(perSecond: number, slower = 4) {
  const figure = new Figure(MAC, ONE_LEG);
  const { first, count, rows } = laidIn(figure)[0]!.find(({ spec }) => spec.kind === 'thrown')!;
  const { points } = figure.scene;
  const [top, end] = [Math.round(0.2 * count), Math.round(0.8 * count)];
  const seen = { top: [] as number[], end: [] as number[] };
  const look = (nowS: number) => {
    if (points[(first + top) * POINT + 2]! > 0) seen.top.push(nowS);
    if (points[(first + end) * POINT + 2]! > 0) seen.end.push(nowS);
  };
  play(figure, new Slow(slower), HIT_S + slower * RUN_S + 2, look, { ...standing, perSecond });
  const fromTo = (times: number[]) => ({ fromS: times[0] ?? NaN, toS: times.at(-1) ?? NaN });
  return {
    top: fromTo(seen.top),
    end: fromTo(seen.end),
    places: [PLACES[rows[top]!]!, PLACES[rows[end]!]!] as const,
  };
}

describe('ears whose time runs slower than that of the limb', () => {
  it('strike the toes one after the other as fast as ever', () => {
    const [slow, slowest] = [toesDown(4), toesDown(8)];
    expect(slow.length).toBeGreaterThan(3);
    slow.forEach((afterS, toe) => expect(afterS).toBeCloseTo(slowest[toe]!, 2));
    // The last toe is down within a quarter of a second of the first, as in the player.
    expect(slow.at(-1)! - slow[0]!).toBeGreaterThan(0.05);
    expect(slow.at(-1)! - slow[0]!).toBeLessThan(0.25);
  });

  it('swing a hanging cable the same in slow pictures as in fast ones', () => {
    const [fast, few] = [hangingEnds(60), hangingEnds(10)];
    const rest = fast[Math.round(10 * HIT_S) - 2]!;
    expect(rest.length).toBeGreaterThanOrEqual(4);
    for (let at = 0; at < rest.length; at += 2) {
      const far = (a: number[], b: number[]) =>
        Math.hypot(a[at]! - b[at]!, a[at + 1]! - b[at + 1]!);
      const swing = Math.max(...fast.map((ends) => far(ends, rest)));
      const apart = Math.max(...fast.map((ends, i) => far(ends, few[i]!)));
      expect(swing).toBeGreaterThan(20);
      // A picture that looked further back than it lasts would hear the strike over four pictures.
      expect(apart).toBeLessThan(0.3 * swing);
    }
  });

  it('throw a line in the picture in which its hit sounds, also when pictures are few', () => {
    const [fast, few] = [thrownSeen(60), thrownSeen(10)];
    expect(few.top.fromS).toBeGreaterThanOrEqual(fast.top.fromS - 1e-9);
    expect(few.top.fromS).toBeLessThanOrEqual(fast.top.fromS + 0.1);
  });

  it('let a thrown line fly where its note is: further down the limb later, by the time the note needs', () => {
    for (const slower of [4, 8]) {
      const { top, end, places } = thrownSeen(60, slower);
      const needsS = slower * RUN_S * (places[1] - places[0]);
      expect(needsS).toBeGreaterThan(0.9);
      expect(end.fromS - top.fromS).toBeGreaterThan(needsS - 0.1);
      expect(end.fromS - top.fromS).toBeLessThan(needsS + 0.1);
    }
  });

  it('keep a thrown line until it has flown at the end of the limb too', () => {
    const { top, end } = thrownSeen(60, 8);
    expect(top.toS - top.fromS).toBeGreaterThan(0.25);
    expect(end.toS - end.fromS).toBeGreaterThan(0.8 * (top.toS - top.fromS));
  });
});
