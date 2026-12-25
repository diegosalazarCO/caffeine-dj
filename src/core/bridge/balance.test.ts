import { describe, expect, it } from 'vitest';
import type { Instrument } from '../dsp/kit.ts';
import { ENERGY, LEVELS } from '../levels.ts';
import { powerToDb } from '../lib/decibels.ts';
import { seededRandom } from '../lib/random.ts';
import { choose } from '../routine.ts';
import { balanced, turnsOfSlots } from './balance.ts';
import { PAIRS, pairOf } from './fake-ends.ts';
import type { Slot, Stroke } from './part.ts';
import { perform } from './perform.ts';

const slot = (name: Slot['name'], beats = 8): Slot => ({
  ...{ name, from: 0, to: beats, beatS: 0.5, lufs: -12.3 },
});
const strokes = (drum: Instrument, count: number, where: Slot, gain = 1): Stroke[] =>
  Array.from({ length: count }, (_, i) => ({
    ...{ slot: where, drum, kit: 'house', beat: i / 2, gain },
  }));
/** What a meter would show if every stroke were heard in full: BS.1770, as the levels were measured. */
const lufs = (drum: Instrument, count: number, seconds: number) =>
  -0.691 + ENERGY[drum][0] + powerToDb((count * LEVELS[drum] ** 2) / seconds);

const [B1, C1, C2] = [slot('B1'), slot('C1'), slot('C2')];

describe('how far a slot is turned', () => {
  it('brings it to the loudness that is asked for, and all after the turn half a unit above', () => {
    // Eight claps in four seconds: -19.2 dB of energy each, at .62.
    expect(lufs('clap', 8, 4)).toBeCloseTo(-21.03, 2);
    const turned = turnsOfSlots([B1, C1, C2].flatMap((each) => strokes('rockSnare', 8, each)));
    const missing = -12.3 - lufs('rockSnare', 8, 4);
    expect(missing).toBeLessThan(6);
    expect(turned.get('B1')).toBeCloseTo(missing, 9);
    for (const name of ['C1', 'C2'] as const)
      expect(turned.get(name)).toBeCloseTo(missing + 0.5, 9);
  });

  it('is never more than 6 dB, and 4 up in a window', () => {
    const window = slot('B window', 4);
    const thin = turnsOfSlots([...strokes('hat', 1, B1), ...strokes('hat', 1, window)]);
    expect([thin.get('B1'), thin.get('B window')]).toEqual([6, 4]);
    expect(turnsOfSlots(strokes('clap', 400, B1)).get('B1')).toBe(-6);
  });

  it.each(['C', 'D'] as const)('hardly moves in %s while the kick plays on', (part) => {
    const [first, second] = [slot(`${part}1`), slot(`${part}2`)];
    const kicks = strokes('clubKick', 4, second);
    const alone = turnsOfSlots([...strokes('hat', 1, first), ...kicks]).get(second.name)!;
    const turned = turnsOfSlots([...strokes('clubKick', 24, first), ...kicks]);
    expect(alone - turned.get(first.name)!).toBeGreaterThan(1.5);
    expect(turned.get(second.name)! - turned.get(first.name)!).toBeCloseTo(1.5, 9);
  });

  describe('that breaks off before a line, or the drop would fall flat', () => {
    const [B2, over] = [slot('B2'), slot('B window', 4)];
    const kicks = (count: number, where: Slot) => strokes('clubKick', count, where);
    // What six and three claps are short of in the four seconds of a half, and in the two of a window.
    const missing = -12.3 - lufs('rockSnare', 6, 4);
    const claps = [...strokes('rockSnare', 6, B2), ...strokes('rockSnare', 3, over)];

    it('is not up in the second half once the kick has gone, and not in the window', () => {
      const turned = turnsOfSlots([...kicks(12, B1), ...claps]);
      expect(turned.get('B1')!).toBeLessThan(missing);
      expect(turned.get('B1')!).toBeGreaterThan(missing - 4);
      expect(turned.get('B2')).toBe(turned.get('B1'));
      expect(turned.get('B window')).toBe(turned.get('B1'));
    });

    it('is no more than 4 dB short of what it should be, or it would be a hole', () => {
      const turned = turnsOfSlots([...kicks(30, B1), ...claps]);
      expect(turned.get('B1')!).toBeLessThan(missing - 4);
      expect(turned.get('B2')).toBeCloseTo(missing - 4, 9);
      expect(turned.get('B window')).toBeCloseTo(missing - 4, 9);
    });

    it('is as loud as ever where no kick was there to leave', () => {
      const turned = turnsOfSlots([...strokes('rockSnare', 12, B1), ...claps]);
      expect(turned.get('B1')!).toBeLessThan(missing);
      expect(turned.get('B2')).toBeCloseTo(missing, 9);
    });

    it('is no further up under the next song, before that is alone', () => {
      const window = slot('D window', 4);
      const turned = turnsOfSlots([...kicks(12, slot('D2')), ...strokes('rockSnare', 3, window)]);
      expect(turned.get('D window')).toBe(turned.get('D2'));
    });
  });

  it('is the same over the live song as right after it', () => {
    const parts = [slot('A1'), slot('A2'), slot('A window', 4)];
    const over = parts.flatMap((part) => strokes('hat', 2, part));
    const turned = turnsOfSlots([...over, ...strokes('clubKick', 16, B1)]);
    for (const { name } of parts) expect(turned.get(name)).toBe(turned.get('B1'));
  });
});

it('counts a short high note for less than a long low one', () => {
  const note = (midi: number, beats: number): Stroke => ({
    ...{ slot: B1, drum: 'round', kit: 'cumbia', beat: 0, gain: 1, note: { midi, beats } },
  });
  // So few strokes that it has to be turned up, but not by the most.
  const dbOf = (stroke: Stroke) => turnsOfSlots(Array(6).fill(stroke)).get('B1')!;
  expect(dbOf(note(40, 0.25))).toBeGreaterThan(dbOf(note(40, 4)));
  expect(dbOf(note(52, 4))).toBeGreaterThan(dbOf(note(40, 4)));
});

it('does not count what marks a line, and gives it its own level', () => {
  const crash: Stroke = { slot: null, drum: 'crash', kit: 'jazz', beat: 0, gain: 0.35 };
  const hats = strokes('rockSnare', 8, B1);
  expect(turnsOfSlots([crash, ...hats])).toEqual(turnsOfSlots(hats));
  expect(balanced([crash, ...hats])[0]!.gain).toBeCloseTo(0.35 * LEVELS.crash, 9);
});

it('turns the first half of every part of a real bridge to one loudness, unless that is too far', () => {
  let exact = 0;
  for (const [i, [from, to]] of [...PAIRS, ...PAIRS, ...PAIRS].entries()) {
    const [live, next] = pairOf(from, to, i);
    const choice = choose(live, next, { seed: i, routines: [] }, seededRandom(i));
    const played = perform(live, next, choice).strokes;
    // Turned once, there is nothing left to turn.
    const again = balanced(played).map((stroke) => ({
      ...{ ...stroke, gain: stroke.gain / LEVELS[stroke.drum] },
    }));
    const [first, second] = [turnsOfSlots(played), turnsOfSlots(again)];
    for (const name of ['B1', 'C1', 'D1'] as const) {
      const db = first.get(name)!;
      expect(db).toBeGreaterThanOrEqual(-6);
      expect(db).toBeLessThanOrEqual(6);
      if (Math.abs(db) === 6) continue;
      expect(Math.abs(second.get(name)!), `${from} to ${to}, ${name}`).toBeLessThan(0.1);
      exact++;
    }
  }
  expect(exact).toBeGreaterThan(400);
});
