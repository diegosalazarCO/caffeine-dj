import { describe, expect, it } from 'vitest';
import { automaticBar, beatAt, nextLine, timeOfBeat, type Deck } from './deck.ts';
import { steadyTrack } from './fake-tracks.ts';
import type { Cues } from './track.ts';

const deck: Deck = {
  id: 'A',
  analysis: steadyTrack(120, { firstDownbeatS: 1 }),
  // Beat 0 at 11 s, and from beat 8 on the tempo is 10 % up.
  segments: [
    { atS: 10, sourceS: 0, rate: 1 },
    { atS: 15, sourceS: 5, rate: 1.1 },
  ],
  entryBar: 0,
};

it('knows when a beat is heard, on both sides of a tempo change', () => {
  expect(timeOfBeat(deck, 0)).toBe(11);
  expect(timeOfBeat(deck, 8)).toBe(15);
  expect(timeOfBeat(deck, 10)).toBeCloseTo(15 + 1 / 1.1, 12);
  for (const beat of [-2, 0, 7.5, 8, 30])
    expect(beatAt(deck, timeOfBeat(deck, beat))).toBeCloseTo(beat, 9);
});

it('finds the next bar line, and accepts one that falls exactly on the moment', () => {
  expect(nextLine(deck, 0, 4)).toEqual({ bar: 0, timeS: 11 });
  expect(nextLine(deck, 11, 1).bar).toBe(0);
  expect(nextLine(deck, 11.01, 1).bar).toBe(1);
  expect(nextLine(deck, 11.01, 4).bar).toBe(4);
});

it('counts the bars of a waltz in threes', () => {
  const waltz = { ...deck, analysis: steadyTrack(120, { beatsPerBar: 3 }) };
  expect(nextLine(waltz, 10.1, 1)).toEqual({ bar: 1, timeS: 11.5 });
});

describe('automaticBar', () => {
  const at = (bars: number, cues: Cues = {}, entryBar = 0): Deck => ({
    ...deck,
    analysis: steadyTrack(120, { bars, cues }),
    entryBar,
  });

  it('is the last phrase line with room for the mix', () => {
    expect(automaticBar(at(128), 16, Infinity)).toBe(112);
    expect(automaticBar(at(127), 16, Infinity)).toBe(104);
    expect(automaticBar(at(127), 8, Infinity)).toBe(112);
  });

  it('respects the mix-out cue and the demo limit', () => {
    expect(automaticBar(at(128, { mixOutBar: 90 }), 16, Infinity)).toBe(90);
    expect(automaticBar(at(128, {}, 12), 16, 32)).toBe(48);
  });

  it('ignores a mix-out cue that the track has passed when it comes in', () => {
    expect(automaticBar(at(128, { mixOutBar: 60 }, 64), 16, Infinity)).toBe(112);
  });

  it('settles for a shorter mix rather than cut the time alone below a phrase', () => {
    expect(automaticBar(at(37, {}, 12), 16, Infinity)).toBe(24);
    expect(automaticBar(at(40, {}, 12), 16, Infinity)).toBe(24);
  });

  it('settles for a shorter mix rather than none', () => {
    expect(automaticBar(at(30, {}, 10), 16, Infinity)).toBe(16);
  });
});
