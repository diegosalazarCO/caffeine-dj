import { describe, expect, it } from 'vitest';
import type { BridgeEnd } from '../routine.ts';
import { Clock, paceOf } from './clock.ts';
import { choiceOf, endOf } from './fake-ends.ts';
import { partsOf } from './part.ts';

/** The time in part B, alone, or in part A, over the song. */
const clockOf = (host: BridgeEnd, part: 'A' | 'B') =>
  new Clock(partsOf(host, host, choiceOf()).find(({ name }) => name === part)!);
const BAR = { from: 16, to: 20 };

it('plays a genre at the speed that is nearest to its home', () => {
  expect(paceOf('urban', 95)).toBe(1);
  expect(paceOf('urban', 180)).toBe(2);
  expect(paceOf('drumAndBass', 87)).toBe(0.5);
  expect(paceOf('house', 125)).toBe(1);
});

describe('the signs of a bar', () => {
  const read = (host: BridgeEnd, bars: readonly string[], span = BAR) =>
    clockOf(host, 'B')
      .signsIn(host.genre, bars, span)
      .map(({ sign, beat, until }) => [sign, beat, until]);

  it('last until the next one, or as long as they are held, but not longer than the span', () => {
    const rock = endOf('rock', 125);
    expect(read(rock, ['x..o--..R-------'])).toEqual([
      ['x', 16, 16.25],
      ['o', 16.75, 17.5],
      ['R', 18, 20],
    ]);
    expect(read(rock, ['x---------------'], { from: 16, to: 18 })).toEqual([['x', 16, 18]]);
  });

  it('take turns bar by bar', () => {
    expect(read(endOf('rock', 125), ['x...............', 'o...............']).length).toBe(1);
    const two = { from: 16, to: 24 };
    expect(read(endOf('rock', 125), ['x...............', 'o...............'], two)).toEqual([
      ['x', 16, 16.25],
      ['o', 20, 20.25],
    ]);
  });

  it('last twice as long where the genre is played at half speed', () => {
    const slow = read(endOf('urban', 180), ['x...x...........'], { from: 16, to: 24 });
    expect(slow.map(([, beat]) => beat)).toEqual([16, 18]);
  });

  it('are refused where a bar has fewer than 16 of them, and not played as a note that nobody wrote', () => {
    const rock = endOf('rock', 125);
    expect(() => read(rock, ['x...x...x...x..'])).toThrow('15 signs');
    expect(() => read(rock, ['x...............', ''], { from: 16, to: 24 })).toThrow('0 signs');
    expect(() => read(rock, [])).toThrow();
    // Only what is played is read, so a span that ends before the gap is as it was.
    expect(read(rock, ['x...x...x...x..'], { from: 16, to: 19.5 }).length).toBe(4);
  });
});

describe('the swing', () => {
  const eighths = 'x.x.............';
  const second = (host: BridgeEnd, part: 'A' | 'B') => {
    const from = part === 'A' ? 0 : 16;
    const signs = clockOf(host, part).signsIn(host.genre, [eighths], { from, to: from + 1 });
    return signs[1]!.beat - from;
  };

  it('is that of the genre, but only alone', () => {
    expect(second(endOf('jazz', 130), 'B')).toBeCloseTo(0.65, 9);
    expect(second(endOf('jazz', 130), 'A')).toBeCloseTo(0.5, 9);
    expect(second(endOf('rock', 130), 'B')).toBeCloseTo(0.5, 9);
  });

  it('is in thirds with a song in thirds', () => {
    for (const part of ['A', 'B'] as const)
      expect(second(endOf('rock', 130, { isTriplet: true }), part)).toBeCloseTo(2 / 3, 9);
  });

  it('moves the sixteenths of hip hop, and not its eighths', () => {
    const clock = clockOf(endOf('hipHop', 180), 'B');
    // At half speed a sixteenth of the genre is an eighth of the song.
    expect([16, 16.5, 17, 17.5].map((beat) => clock.swung(beat))).toEqual([
      ...[16, expect.closeTo(16.6, 9), 17, expect.closeTo(17.6, 9)],
    ]);
  });
});

it('gives players turns of so many beats', () => {
  const clock = clockOf(endOf('rock', 125), 'B');
  expect(clock.turnsIn({ from: 24, to: 28 }, 1, 4)).toEqual([{ turn: 0, from: 24, to: 28 }]);
  expect(clock.turnsIn({ from: 22, to: 28 }, 2, 4)).toEqual([
    { turn: 1, from: 22, to: 24 },
    { turn: 0, from: 24, to: 28 },
  ]);
  expect(clock.turnsIn({ from: 22, to: 28 }, 0, 4)).toEqual([]);
});
