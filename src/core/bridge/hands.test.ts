import { describe, expect, it } from 'vitest';
import type { Instrument } from '../dsp/kit.ts';
import type { Genre } from '../genre.ts';
import { seededRandom } from '../lib/random.ts';
import { mean } from '../lib/stats.ts';
import { leaning, played } from './hands.ts';
import type { Stroke } from './part.ts';

const END = 5000;
const strokes = (drum: Instrument, kit: Genre, facts: Partial<Stroke> = {}): Stroke[] =>
  Array.from({ length: 4000 }, (_, i) => ({
    ...{ slot: null, drum, kit, beat: 1 + i, gain: 1 },
    ...facts,
  }));
const play = (each: readonly Stroke[]) => played(each, END, seededRandom(1));

it('leans on the beat with what keeps the time, but not with a soft stroke', () => {
  const gains = (drum: Instrument, facts: Partial<Stroke> = {}) =>
    [4, 4.25, 4.5, 4.75, 4.65, 5].map(
      (beat) => leaning({ slot: null, drum, kit: 'rock', beat, gain: 1, ...facts }).gain,
    );
  expect(gains('rockHat')).toEqual([1, 0.84, 0.9, 0.84, 0.84, 1]);
  expect(gains('ride')).toEqual(gains('rockHat'));
  expect(gains('rockSnare')).toEqual([1, 1, 1, 1, 1, 1]);
  expect(gains('rockHat', { gain: 0.3, isSoft: true })).toEqual(Array(6).fill(0.3));
});

describe('which recording a stroke takes', () => {
  it('is never the same twice in a row, however many there are', () => {
    const takes = play(strokes('rockSnare', 'rock')).map(({ take }) => take);
    expect(takes[0]).toBeLessThan(10);
    for (let recordings = 2; recordings <= 10; recordings++)
      for (const [i, take] of takes.slice(1).entries())
        expect(take % recordings).not.toBe(takes[i]! % recordings);
  });

  it('is counted for each kit, each drum, and soft or not', () => {
    const one = (facts: Partial<Stroke>): Stroke => ({
      ...{ slot: null, drum: 'hat', kit: 'house', beat: 1, gain: 1, ...facts },
    });
    const kinds = [one({}), one({ kit: 'hipHop' }), one({ isSoft: true }), one({ drum: 'clap' })];
    // The first of each kind.
    for (const { take } of play(kinds)) expect(take).toBeLessThan(10);
    expect(play([...kinds, one({})])[4]!.take).toBeGreaterThan(play(kinds)[0]!.take);
  });
});

describe('how far a stroke is off the beat', () => {
  const lateMs = (drum: Instrument, kit: Genre) =>
    play(strokes(drum, kit)).map(({ lateS = 0 }) => 1000 * lateS);
  const spread = (values: readonly number[]) => {
    const middle = mean(values);
    return Math.sqrt(mean(values.map((value) => (value - middle) ** 2)));
  };

  it.each([
    ['rockSnare', 'rock', 2, 3],
    ['rockSnare', 'hipHop', 11, 3],
    ['hat', 'house', 0, 2],
    ['hat', 'hipHop', 0, 6],
    ['brush', 'jazz', 4, 7],
  ] as const)('%s of %s: %f ms late, and %f ms of play', (drum, kit, late, jitter) => {
    const all = lateMs(drum, kit);
    expect(mean(all)).toBeCloseTo(late, 0);
    // Of the jitter six tenths are usual, a little less because nobody strays further than 2.2 times that.
    expect(spread(all) / jitter).toBeGreaterThan(0.55);
    expect(spread(all) / jitter).toBeLessThan(0.6);
    const furthest = Math.max(...all.map((each) => Math.abs(each - late)));
    expect(furthest).toBeCloseTo(2.2 * 0.6 * jitter, 6);
  });

  it('is nothing for a machine', () => {
    const machines = [
      ...[
        ['hat', 'drumAndBass'],
        ['clubKick', 'house'],
        ['deepKick', 'urban'],
        ['sub', 'urban'],
      ],
    ] as const;
    for (const [drum, kit] of machines) {
      const hits = play(strokes(drum as Instrument, kit as Genre));
      for (const hit of hits) expect(hit).not.toHaveProperty('lateS');
    }
  });

  it('never comes before the bridge, and is nothing on its last line', () => {
    for (const { lateS = 0 } of play(strokes('rockHat', 'rock', { beat: 0 })))
      expect(lateS).toBeGreaterThanOrEqual(0);
    for (const hit of play(strokes('crash', 'rock', { beat: END })))
      expect(hit).not.toHaveProperty('lateS');
  });
});

it('gives a note its frequency', () => {
  const [stroke] = strokes('round', 'cumbia', { note: { midi: 33, beats: 2 } });
  expect(play([stroke!])[0]!.note).toEqual({ hz: 55, beats: 2 });
  expect(play([stroke!])[0]).not.toHaveProperty('slot');
});
