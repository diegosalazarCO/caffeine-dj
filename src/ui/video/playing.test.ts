import { describe, expect, it, vi } from 'vitest';
import type { Note, Role, Sheet } from '../../core/sheet/sheet.ts';
import { CROSSED_LEGS } from '../leg/crossed-legs.ts';
import { Figure } from '../leg/figure.ts';
import { ONE_LEG } from '../leg/one-leg.ts';
import { STYLE } from '../leg/scene.ts';
import { Spring } from '../leg/swing.ts';
import { outlineOf, pointsOf } from '../leg/testing.ts';
import { roomOf } from './layout.ts';
import { planOf } from './plans.ts';
import { LEAD_S, LONGEST_STEP_S, Playing, playingOf } from './playing.ts';

const ROOM = roomOf({ width: 1920, height: 1080 });

const sheetOf = (role: Role, notes: readonly Note[], lengthS = 30): Sheet => ({
  ...{ title: 'Test', bpm: 120, beatsPerBar: 4, firstBeatS: 0, lengthS },
  parts: [{ name: role, role, notes }],
  ...{ fullness: [], tension: [], chords: [] },
});
const note = (atS: number, lengthS: number, midi: number | null = null): Note => ({
  ...{ atS, lengthS, midi },
  strength: 1,
});
/** A kick on every beat, a bass that holds a note for each bar, and something in between. */
const SONG: Sheet = {
  ...sheetOf('kick', []),
  parts: [
    { name: 'kick', role: 'kick', notes: Array.from({ length: 60 }, (_, i) => note(i / 2, 0.1)) },
    {
      name: 'sub',
      role: 'bass',
      notes: Array.from({ length: 15 }, (_, i) => note(2 * i, 1.8, 36)),
    },
    {
      name: 'riff',
      role: 'tune',
      notes: Array.from({ length: 120 }, (_, i) => note(i / 4, 0.12, 60 + (i % 5))),
    },
  ],
};

const framesTo = (playing: Playing, fromS: number, toS: number, perSecond = 30): Playing => {
  for (let i = 0; fromS + i / perSecond <= toS + 1e-9; i++) playing.moveTo(fromS + i / perSecond);
  return playing;
};
const pointsAt = (playing: Playing): Float32Array => playing.scene.points.slice();
/** The furthest that a point of one picture is from the same point of another, in pixels. */
function furthest(one: Float32Array, other: Float32Array): number {
  let most = 0;
  for (let i = 0; i < one.length; i++) most = Math.max(most, Math.abs(one[i]! - other[i]!));
  return most;
}

/** Of the cable that draws the front edge, from the top to the toes: how many times as wide as at rest each point is. */
function openings(playing: Playing): number[] {
  const { scene } = playing;
  const [front] = outlineOf(scene) as [number];
  const rest = scene.styles[front * STYLE + 1]!;
  return pointsOf(scene, front).map(({ half }) => half / rest);
}
const openShare = (playing: Playing) => {
  const wide = openings(playing);
  return wide.filter((times) => times > 1.3).length / wide.length;
};

describe('the same sheet and the same times', () => {
  it('give the same figure to the last bit', () => {
    const [one, other] = [0, 1].map(() =>
      framesTo(new Playing(SONG, ROOM, CROSSED_LEGS), 3, 6),
    ) as [Playing, Playing];
    expect(pointsAt(other)).toEqual(pointsAt(one));
    expect(other.scene.styles).toEqual(one.scene.styles);
  });

  it('give it again after a time before the last one, with a figure that is new', () => {
    const fresh = framesTo(new Playing(SONG, ROOM, ONE_LEG), 3, 4);
    const again = framesTo(new Playing(SONG, ROOM, ONE_LEG), 8, 9);
    const before = again.scene;
    framesTo(again, 3, 4);
    expect(again.scene).not.toBe(before);
    expect(pointsAt(again)).toEqual(pointsAt(fresh));
    expect(again.scene.styles).toEqual(fresh.scene.styles);
  });

  it('keep the figure that was made first, so that what was painted before the first picture stays', () => {
    const playing = new Playing(SONG, ROOM, ONE_LEG);
    const first = playing.scene;
    framesTo(playing, 3, 4);
    expect(playing.scene).toBe(first);
  });
});

describe('a step', () => {
  /** How long each step of the figure was, for pictures at so many a second from 3 s to 5 s of the song. */
  function stepsAt(perSecond: number): number[] {
    const move = vi.spyOn(Figure.prototype, 'move');
    const playing = new Playing(SONG, ROOM, ONE_LEG);
    playing.moveTo(3);
    move.mockClear();
    framesTo(playing, 3, 5, perSecond);
    const steps = move.mock.calls.map(([, , dtS]) => dtS);
    move.mockRestore();
    return steps;
  }

  // The springs and strings of a figure are made for the pictures of a screen.
  it.each([
    { perSecond: 60, each: 1 },
    { perSecond: 30, each: 2 },
    { perSecond: 25, each: 3 },
    { perSecond: 24, each: 3 },
    { perSecond: 0.5, each: 120 },
  ])('is never longer than a 60th of a second, at $perSecond pictures a second', (wanted) => {
    const steps = stepsAt(wanted.perSecond);
    expect(steps).toHaveLength(2 * wanted.perSecond * wanted.each);
    for (const dtS of steps) {
      expect(dtS).toBeLessThanOrEqual(LONGEST_STEP_S + 1e-9);
      expect(dtS).toBeCloseTo(1 / wanted.perSecond / wanted.each, 9);
    }
  });

  it('refuses what is no time', () => {
    expect(() => new Playing(SONG, ROOM, ONE_LEG).moveTo(Number.NaN)).toThrow(RangeError);
  });
});

describe('a figure that begins in the middle of a song', () => {
  it('stands as one that came all the way', () => {
    const whole = framesTo(new Playing(SONG, ROOM, ONE_LEG), 0, 21);
    const part = new Playing(SONG, ROOM, ONE_LEG);
    part.moveTo(21);
    // The leg turns slowly all the time. Its edge shows how it stands.
    const [front] = outlineOf(whole.scene) as [number];
    const [all, late] = [pointsOf(whole.scene, front), pointsOf(part.scene, front)];
    all.forEach(({ x, y }, i) => {
      expect(late[i]!.x).toBeCloseTo(x, 2);
      expect(late[i]!.y).toBeCloseTo(y, 2);
    });
  });

  it(`has danced for ${LEAD_S} seconds, so its limbs are full of what was played`, () => {
    const whole = framesTo(new Playing(SONG, ROOM, ONE_LEG), 0, 12);
    const part = new Playing(SONG, ROOM, ONE_LEG);
    part.moveTo(12);
    const [all, late] = [openings(whole), openings(part)];
    all.forEach((times, i) => expect(late[i]).toBeCloseTo(times, 1));
  });

  it('dances from its first picture on, at the very beginning too', () => {
    const playing = new Playing(SONG, ROOM, ONE_LEG);
    const rest = pointsAt(playing);
    playing.moveTo(0);
    expect(furthest(pointsAt(playing), rest)).toBeGreaterThan(2);
  });
});

describe('on its cable', () => {
  it('a hit is a short bead, and it runs down the limb in a bar', () => {
    const playing = new Playing(sheetOf('kick', [note(10, 0.1)]), ROOM, ONE_LEG);
    const middles: number[] = [];
    for (const timeS of [10.3, 11, 11.7]) {
      playing.moveTo(timeS);
      const wide = openings(playing);
      const open = wide.flatMap((times, i) => (times > 1.3 ? [i / wide.length] : []));
      expect(open.length / wide.length).toBeGreaterThan(0.03);
      expect(open.length / wide.length).toBeLessThan(0.3);
      middles.push(open[open.length >> 1]!);
    }
    expect(middles[0]).toBeLessThan(0.3);
    expect(middles[1]).toBeGreaterThan(0.35);
    expect(middles[1]).toBeLessThan(0.65);
    expect(middles[2]).toBeGreaterThan(0.7);
    playing.moveTo(12.4);
    expect(openShare(playing)).toBe(0);
  });

  it('a held note is a long opening', () => {
    const playing = new Playing(sheetOf('kick', [note(10, 1.5)]), ROOM, ONE_LEG);
    playing.moveTo(11.6);
    expect(openShare(playing)).toBeGreaterThan(0.6);
  });
});

describe('one kick', () => {
  /** All blows that the limb got while this note passed, as speeds. */
  function blowsOf(lengthS: number): number[] {
    const push = vi.spyOn(Spring.prototype, 'push');
    framesTo(new Playing(sheetOf('kick', [note(10, lengthS)]), ROOM, ONE_LEG), 9, 12);
    const blows = push.mock.calls.map(([speed]) => speed).filter((speed) => speed > 0);
    push.mockRestore();
    return blows;
  }
  const sum = (blows: readonly number[]) => blows.reduce((a, b) => a + b, 0);
  const { speed } = ONE_LEG.limbs[0]!.steps.kick;

  it('is one blow: the limb is pushed while the note rises, and by no more than its level', () => {
    const blows = blowsOf(0.1);
    // In an empty passage a note counts by less than 1, and never by more.
    expect(sum(blows)).toBeGreaterThan(0.5 * speed);
    expect(sum(blows)).toBeLessThanOrEqual(speed);
    // It rises in a fiftieth of a second: two pictures at most, each in two steps.
    expect(blows.length).toBeLessThanOrEqual(4);
  });

  it('that is held pushes once, and not again where it ends', () => {
    expect(sum(blowsOf(0.5))).toBeCloseTo(sum(blowsOf(0.1)), 6);
    expect(blowsOf(0.5)).toHaveLength(blowsOf(0.1).length);
  });
});

describe('a figure that a score runs into', () => {
  /** A beat of the song: so long is the way of a note from the score into the body. */
  const LATE_S = 0.5;
  const one = sheetOf('kick', [note(10, 0.1)]);
  /** At which pictures the limb was pushed, in seconds of the song. */
  function pushedAt(lateS: number): number[] {
    const push = vi.spyOn(Spring.prototype, 'push');
    const playing = new Playing(one, ROOM, ONE_LEG, lateS);
    const times: number[] = [];
    let pushes = 0;
    for (let timeS = 9; timeS <= 12; timeS += 1 / 30) {
      playing.moveTo(timeS);
      const now = push.mock.calls.filter(([speed]) => speed > 0).length;
      if (now > pushes) times.push(timeS);
      pushes = now;
    }
    push.mockRestore();
    return times;
  }
  /** Where the bead of the kick is on the front cable, as shares of the way down, or nothing where there is none. */
  function beadAt(lateS: number, timeS: number): number | undefined {
    const playing = new Playing(one, ROOM, ONE_LEG, lateS);
    playing.moveTo(timeS);
    const wide = openings(playing);
    const open = wide.flatMap((times, i) => (times > 1.3 ? [i / wide.length] : []));
    return open[open.length >> 1];
  }

  it('is pushed by a kick when it sounds, as one without a score', () => {
    const late = pushedAt(LATE_S);
    expect(late).toEqual(pushedAt(0));
    expect(late[0]).toBeGreaterThanOrEqual(10);
    expect(late.at(-1)).toBeLessThan(10.07);
  });

  it('gets the bead of that kick at the top of its cable a beat later, and at the toes a beat later too', () => {
    expect(beadAt(0, 10.3)).toBeLessThan(0.3);
    expect(beadAt(LATE_S, 10.3)).toBeUndefined();
    for (const timeS of [10.3, 11, 11.7])
      expect(beadAt(LATE_S, timeS + LATE_S)).toBeCloseTo(beadAt(0, timeS)!, 6);
    // So it is still above the toes when one without a score has let it go.
    expect(beadAt(0, 12.2)).toBeUndefined();
    expect(beadAt(LATE_S, 12.2)).toBeGreaterThan(0.7);
  });
});

describe('the figure of a film', () => {
  const WIDE = { width: 1920, height: 1080 };
  const one = sheetOf('kick', [note(10, 0.1)]);
  const planned = (layout: 'body' | 'score' | 'figure') => planOf(layout, WIDE, 2, 0.5);
  const beadOf = (playing: Playing) => {
    const wide = openings(playing);
    const open = wide.flatMap((times, i) => (times > 1.3 ? [i / wide.length] : []));
    return open[open.length >> 1];
  };

  it('gets its notes as late as the score beside it lets them go', () => {
    const plan = planned('body');
    expect(plan.score!.joinS).toBe(0.5);
    const beside = playingOf(one, plan, ONE_LEG)!;
    beside.moveTo(10.3);
    expect(beadOf(beside)).toBeUndefined();
    beside.moveTo(10.8);
    expect(beadOf(beside)).toBeLessThan(0.3);
  });

  it('is the same alone as ever, with a note at the top of its cable when it sounds', () => {
    const plan = planned('figure');
    const alone = playingOf(one, plan, ONE_LEG)!;
    const plain = new Playing(one, roomOf(plan.figure!), ONE_LEG);
    for (const timeS of [10.3, 11]) {
      alone.moveTo(timeS);
      plain.moveTo(timeS);
      expect(pointsAt(alone)).toEqual(pointsAt(plain));
      expect(alone.scene.styles).toEqual(plain.scene.styles);
    }
    expect(beadOf(alone)).toBeGreaterThan(0.35);
  });

  it('is not there where the score is alone', () => {
    expect(playingOf(one, planned('score'), ONE_LEG)).toBeNull();
  });
});

describe('after the song', () => {
  it('the figure comes to rest', () => {
    const playing = framesTo(new Playing(sheetOf('kick', [note(1, 0.1)], 4), ROOM, ONE_LEG), 2, 8);
    const still = pointsAt(playing);
    framesTo(playing, 8, 9);
    expect(pointsAt(playing)).toEqual(still);
  });
});
