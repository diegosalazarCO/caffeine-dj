import { describe, expect, it } from 'vitest';
import { seededRandom } from '../lib/random.ts';
import { asSheet, ROLES } from './sheet.ts';
import type { Note, Part, Role, Sheet } from './sheet.ts';
import {
  FALL_S,
  HELD_SHARE,
  NOTCH_S,
  NOTCH_SHARE,
  RISE_S,
  ROLE_STRANDS,
  SHORTEST_S,
  SINK_S,
  STRAND_COUNT,
  STRAY_SHARE,
  Strands,
} from './strands.ts';

const note = (atS: number, lengthS: number, midi: number | null, strength = 1): Note => ({
  atS,
  lengthS,
  midi,
  strength,
});

const part = (name: string, role: Role, notes: readonly Note[]): Part => ({ name, role, notes });

/** A song of 10 seconds at 120 BPM with these parts. */
const sheetOf = (parts: readonly Part[], more: Partial<Sheet> = {}): Sheet => ({
  title: 'Test',
  bpm: 120,
  beatsPerBar: 4,
  firstBeatS: 0,
  lengthS: 10,
  parts,
  fullness: [],
  tension: [],
  chords: [],
  ...more,
});

/** The levels of the kick's strand in a song that has only these strokes of it. */
const kickOf = (...notes: Note[]): ((timeS: number) => number) => {
  const strands = new Strands(sheetOf([part('kick', 'kick', notes)]));
  return (timeS) => strands.levelAt(0, timeS);
};

describe('ROLE_STRANDS', () => {
  it.each<[Role, number, number]>([
    ['kick', 0, 0],
    ['bass', 1, 2],
    ['chords', 2, 5],
    ['tune', 4, 7],
    ['voice', 5, 8],
    ['drum', 8, 9],
    ['cymbal', 10, 11],
  ])('gives %s the strands %i to %i', (role, first, last) => {
    expect(ROLE_STRANDS[role]).toEqual({ first, last });
  });

  it('has every role, on strands that there are', () => {
    expect(Object.keys(ROLE_STRANDS)).toEqual([...ROLES]);
    for (const { first, last } of Object.values(ROLE_STRANDS)) {
      expect(first).toBeGreaterThanOrEqual(0);
      expect(last).toBeGreaterThanOrEqual(first);
      expect(last).toBeLessThan(STRAND_COUNT);
    }
  });

  it('never puts a lower role above a higher one', () => {
    const order: Role[] = ['kick', 'bass', 'chords', 'tune', 'voice', 'drum', 'cymbal'];
    order.slice(1).forEach((role, i) => {
      expect(ROLE_STRANDS[role].first).toBeGreaterThanOrEqual(ROLE_STRANDS[order[i]!].first);
      expect(ROLE_STRANDS[role].last).toBeGreaterThanOrEqual(ROLE_STRANDS[order[i]!].last);
    });
  });
});

describe('the strand of a note with a pitch', () => {
  // A tune from C4 to C5 on the strands 4 to 7: a third of the octave for each step between them.
  const tune = part('lead', 'tune', [note(0, 1, 60), note(1, 1, 72)]);
  const strands = new Strands(sheetOf([tune]));

  it.each([
    [60, 4],
    [61, 4],
    [62, 5],
    [64, 5],
    [66, 6],
    [69, 6],
    [70, 7],
    [72, 7],
  ])('puts note %i of a tune from 60 to 72 on strand %i', (midi, strand) => {
    expect(strands.strandOf(tune, note(0, 1, midi))).toBe(strand);
  });

  it('takes a sung note between two keys', () => {
    expect(strands.strandOf(tune, note(0, 1, 61.9))).toBe(4);
    expect(strands.strandOf(tune, note(0, 1, 62.1))).toBe(5);
  });

  it('keeps a note beyond what the role plays on its outer strand', () => {
    expect(strands.strandOf(tune, note(0, 1, 40))).toBe(4);
    expect(strands.strandOf(tune, note(0, 1, 90))).toBe(7);
  });

  it('puts a role with one pitch only on its first strand', () => {
    const bass = part('sub', 'bass', [note(0, 1, 36), note(1, 1, 36)]);
    expect(new Strands(sheetOf([bass])).strandOf(bass, bass.notes[1]!)).toBe(1);
  });

  it('uses the highest strand of the role for its highest note', () => {
    const bass = part('sub', 'bass', [note(0, 1, 36), note(1, 1, 43)]);
    const voice = part('words', 'voice', [note(0, 1, 57.5), note(1, 1, 69)]);
    const all = new Strands(sheetOf([bass, voice]));
    expect(bass.notes.map((each) => all.strandOf(bass, each))).toEqual([1, 2]);
    expect(voice.notes.map((each) => all.strandOf(voice, each))).toEqual([5, 8]);
  });

  it('lets two parts of one role share a strand on the same note', () => {
    // Together they reach from 48 to 72, so 60 is in the middle of the strands 2 to 5 for both.
    const low = part('pad', 'chords', [note(0, 1, 48), note(0, 1, 60)]);
    const high = part('keys', 'chords', [note(0, 1, 60), note(0, 1, 72)]);
    const both = new Strands(sheetOf([low, high]));
    expect(low.notes.map((each) => both.strandOf(low, each))).toEqual([2, 4]);
    expect(high.notes.map((each) => both.strandOf(high, each))).toEqual([4, 5]);
  });

  it('has a range from the 5th to the 95th of a hundred notes', () => {
    expect(STRAY_SHARE).toBe(0.05);
  });

  describe('with a stray note', () => {
    // 39 notes of a tune on C, E, G sharp and C, and one four octaves above them.
    const usual = [60, 64, 68, 72];
    const notes = Array.from({ length: 39 }, (_, i) => note(i, 1, usual[i % 4]!));
    const riff = part('riff', 'tune', [...notes, note(39, 1, 120)]);
    const strands = new Strands(sheetOf([riff], { lengthS: 40 }));

    it.each([
      [60, 4],
      [64, 5],
      [66, 6],
      [68, 6],
      [72, 7],
    ])('still spreads the others over all strands: note %i on strand %i', (midi, strand) => {
      expect(strands.strandOf(riff, note(0, 1, midi))).toBe(strand);
    });

    it('puts the stray one on the outer strand', () => {
      expect(strands.strandOf(riff, riff.notes[39]!)).toBe(7);
    });

    it('does the same for one far below', () => {
      const low = part('riff', 'tune', [note(39, 1, 12), ...notes]);
      const below = new Strands(sheetOf([low], { lengthS: 40 }));
      expect(usual.map((midi) => below.strandOf(low, note(0, 1, midi)))).toEqual([4, 5, 6, 7]);
      expect(below.strandOf(low, low.notes[0]!)).toBe(4);
    });

    it('counts the notes of all parts of the role together', () => {
      const lead = part('lead', 'tune', notes);
      const leap = part('leap', 'tune', [note(39, 1, 120)]);
      const both = new Strands(sheetOf([lead, leap], { lengthS: 40 }));
      expect(usual.map((midi) => both.strandOf(lead, note(0, 1, midi)))).toEqual([4, 5, 6, 7]);
      expect(both.strandOf(leap, leap.notes[0]!)).toBe(7);
    });

    it('takes all that a role of fewer than 20 notes plays as its range', () => {
      const few = part('riff', 'tune', [...notes.slice(0, 18), note(39, 1, 120)]);
      const all = new Strands(sheetOf([few], { lengthS: 40 }));
      // From 60 to 120 the usual notes are in the lowest fifth.
      expect(usual.map((midi) => all.strandOf(few, note(0, 1, midi)))).toEqual([4, 4, 4, 5]);
      expect(all.strandOf(few, few.notes[18]!)).toBe(7);
    });
  });

  it('gives a role that nearly always plays one note a second strand for the others', () => {
    const roots = Array.from({ length: 38 }, (_, i) => note(i, 1, 36));
    const bass = part('sub', 'bass', [...roots, note(38, 1, 43), note(39, 1, 43)]);
    const strands = new Strands(sheetOf([bass], { lengthS: 40 }));
    expect(strands.strandOf(bass, bass.notes[0]!)).toBe(1);
    expect(strands.strandOf(bass, bass.notes[39]!)).toBe(2);
  });

  it('does not let another role move it', () => {
    const bass = part('sub', 'bass', [note(0, 1, 24), note(1, 1, 96)]);
    const all = new Strands(sheetOf([tune, bass]));
    expect(all.strandOf(tune, note(0, 1, 66))).toBe(6);
  });
});

describe('the strand of a stroke without a pitch', () => {
  const snare = part('snare', 'drum', [note(0, 0.1, null)]);
  const kick = part('kick', 'kick', [note(0, 0.1, null)]);
  const clap = part('clap', 'drum', [note(0, 0.1, null)]);
  const toms = part('toms', 'drum', [note(0, 0.1, null)]);
  const thump = part('thump', 'kick', [note(0, 0.1, null)]);
  const hat = part('hat', 'cymbal', [note(0, 0.1, null)]);
  const strands = new Strands(sheetOf([snare, kick, clap, toms, thump, hat]));
  const strandOf = (of: Part): number => strands.strandOf(of, of.notes[0]!);

  it('gives the drums of two parts two strands, in the order of the sheet', () => {
    expect([strandOf(snare), strandOf(clap)]).toEqual([8, 9]);
  });

  it('begins again when the strands of the role run out', () => {
    expect(strandOf(toms)).toBe(8);
    expect([strandOf(kick), strandOf(thump)]).toEqual([0, 0]);
  });

  it('counts only the parts of the same role', () => {
    expect(strandOf(hat)).toBe(10);
  });

  it('puts a part that is not of this sheet on the first strand of its role', () => {
    expect(strandOf(part('ride', 'cymbal', [note(0, 0.1, null)]))).toBe(10);
  });

  it('goes by the pitch for a drum that has one, in the same part', () => {
    const kit = part('kit', 'drum', [note(0, 0.1, 38), note(1, 0.1, 45), note(2, 0.1, null)]);
    const tuned = new Strands(sheetOf([kit]));
    expect(kit.notes.map((each) => tuned.strandOf(kit, each))).toEqual([8, 9, 8]);
  });
});

describe('the level of one note', () => {
  // Held for two seconds from 1 s on, at half strength.
  const level = kickOf(note(1, 2, null, 0.5));

  it.each([
    ['before it', 0.99, 0],
    ['as it begins', 1, 0],
    ['halfway up', 1.01, 0.25],
    ['at its head', 1.02, 0.5],
    ['halfway down to its body', 1.12, 0.45],
    ['in its body', 1.22, 0.4],
    ['in its middle', 2, 0.4],
    ['at its end', 3, 0.4],
    ['halfway out', 3.04, 0.2],
    ['three quarters out', 3.06, 0.1],
    ['gone', 3.08, 0],
    ['long after', 5, 0],
  ])('%s, at %d s, is %d', (_, timeS, expected) => {
    expect(level(timeS)).toBeCloseTo(expected, 6);
  });

  it('has the times that its constants say', () => {
    expect([RISE_S, SINK_S, HELD_SHARE, FALL_S, SHORTEST_S]).toEqual([0.02, 0.2, 0.8, 0.08, 0.06]);
  });

  it('stays within 20 percent of its strength while it is held', () => {
    for (let timeS = 1 + RISE_S; timeS <= 3; timeS += 0.0037) {
      expect(level(timeS)).toBeGreaterThanOrEqual(0.4 - 1e-6);
      expect(level(timeS)).toBeLessThanOrEqual(0.5 + 1e-6);
    }
  });

  it('reads straight between two steps of its table', () => {
    expect(level(1.0125)).toBeCloseTo(0.3125, 6);
    expect(level(3.0333)).toBeCloseTo(0.4 * (1 - 0.0333 / 0.08), 6);
  });

  it('is on its own strand only', () => {
    const tune = part('lead', 'tune', [note(1, 2, 60), note(1, 2, 72, 0.5)]);
    const strands = new Strands(sheetOf([tune]));
    const levels = Array.from({ length: STRAND_COUNT }, (_, strand) => strands.levelAt(strand, 2));
    expect(levels.map((each) => Math.round(each * 100) / 100)).toEqual([
      0, 0, 0, 0, 0.8, 0, 0, 0.4, 0, 0, 0, 0,
    ]);
  });

  it('begins on the nearest step, 2.5 ms away at most, and reaches its whole strength', () => {
    const late = kickOf(note(1.002, 2, null, 0.5));
    const early = kickOf(note(0.998, 2, null, 0.5));
    for (const each of [late, early]) {
      expect(each(1)).toBe(0);
      expect(each(1.02)).toBeCloseTo(0.5, 6);
      expect(each(3.08)).toBe(0);
    }
  });

  it('shows nothing of a note without strength', () => {
    const silent = kickOf(note(1, 2, null, 0));
    expect([1.02, 2, 3].map(silent)).toEqual([0, 0, 0]);
  });
});

describe('a hit', () => {
  it.each([0, 0.001, 0.01, 0.05, 0.06])('of %d s is seen for 0.06 s and then fades', (lengthS) => {
    const level = kickOf(note(2, lengthS, null));
    expect(level(2.02)).toBeCloseTo(1, 6);
    // 0.04 s into the 0.2 s in which a note sinks by a fifth.
    expect(level(2.06)).toBeCloseTo(0.96, 6);
    expect(level(2.1)).toBeCloseTo(0.48, 6);
    expect(level(2.14)).toBe(0);
  });

  it('is never below 20 percent under its strength in those 0.06 s', () => {
    const level = kickOf(note(2, 0.01, null, 0.7));
    for (let timeS = 2.02; timeS <= 2.06; timeS += 0.001)
      expect(level(timeS)).toBeGreaterThanOrEqual(0.7 * 0.8);
  });

  it('is longer when it is longer', () => {
    const level = kickOf(note(2, 0.1, null));
    expect(level(2.1)).toBeCloseTo(0.92, 6);
    expect(level(2.14)).toBeCloseTo(0.46, 6);
    expect(level(2.18)).toBe(0);
  });
});

describe('two notes on one strand', () => {
  it('shows the stronger one, and not their sum', () => {
    const level = kickOf(note(1, 2, null, 0.9), note(2, 0.5, null, 0.3));
    expect(level(2.02)).toBeCloseTo(0.72, 6);
    expect(level(2.3)).toBeCloseTo(0.72, 6);
  });

  it('dips before a strike over a held note, and the held level is back after it', () => {
    const level = kickOf(note(1, 2, null, 0.3), note(2, 0.06, null, 1));
    expect(level(1.97)).toBeCloseTo(0.24, 6);
    expect(level(1.985)).toBeCloseTo(0.24 * 0.575, 6);
    expect(level(2)).toBeCloseTo(0.036, 6);
    expect(level(2.02)).toBeCloseTo(1, 6);
    expect(level(2.1)).toBeCloseTo(0.48, 6);
    expect(level(2.14)).toBeCloseTo(0.24, 6);
    expect(level(2.5)).toBeCloseTo(0.24, 6);
    expect(level(3)).toBeCloseTo(0.24, 6);
  });

  it('dips before a weak note under a strong held one too, which is back at the head', () => {
    const level = kickOf(note(1, 2, null, 0.9), note(2, 0.5, null, 0.3));
    expect(level(1.97)).toBeCloseTo(0.72, 6);
    expect(level(2)).toBeCloseTo(0.108, 6);
    expect(level(2.01)).toBeCloseTo(0.72 * 0.575, 6);
    expect(level(2.02)).toBeCloseTo(0.72, 6);
  });

  it('does not care which of them the sheet names first', () => {
    const one = kickOf(note(1, 2, null, 0.3), note(2, 0.06, null, 1));
    const other = kickOf(note(2, 0.06, null, 1), note(1, 2, null, 0.3));
    for (let timeS = 0.9; timeS < 3.2; timeS += 0.01) expect(other(timeS)).toBe(one(timeS));
  });

  it('cuts a notch before a note that follows another without a gap', () => {
    const level = kickOf(note(1, 1, null), note(2, 1, null));
    expect(level(1.97)).toBeCloseTo(0.8, 6);
    expect(level(1.985)).toBeCloseTo(0.46, 6);
    expect(level(2)).toBeCloseTo(0.12, 6);
    expect(level(2.01)).toBeCloseTo(0.5, 6);
    expect(level(2.02)).toBeCloseTo(1, 6);
    expect(level(2.22)).toBeCloseTo(0.8, 6);
  });

  it('has a notch as long and as deep as its constants say', () => {
    expect([NOTCH_S, NOTCH_SHARE]).toEqual([0.03, 0.15]);
  });

  it.each([
    ['held to the next one', 60 / 122.5 / 4],
    ['short, as of a hat', 0.03],
    ['ringing into each other', 0.4],
  ])('shows sixteenths at 122.5 BPM as strokes with a gap between any two: %s', (_, lengthS) => {
    const everyS = 60 / 122.5 / 4;
    const beginsS = Array.from({ length: 32 }, (_, i) => 1 + i * everyS);
    const level = kickOf(...beginsS.map((atS) => note(atS, lengthS, null, 0.7)));
    /** Where the table has a beginning. */
    const onStep = (timeS: number): number => Math.round(timeS * 200) / 200;
    beginsS.slice(1).forEach((atS, i) => {
      const [headS, nextHeadS] = [onStep(beginsS[i]!) + RISE_S, onStep(atS) + RISE_S];
      expect(level(headS)).toBeCloseTo(0.7, 6);
      expect(level(nextHeadS)).toBeCloseTo(0.7, 6);
      let lowest = 1;
      for (let timeS = headS; timeS < nextHeadS; timeS += 0.001)
        lowest = Math.min(lowest, level(timeS));
      expect(lowest).toBeLessThan(0.7 / 3);
      // The gap is deepest where the note begins, and below a third for 0.01 s around it.
      expect(level(onStep(atS))).toBeLessThanOrEqual(0.7 * NOTCH_SHARE);
      expect(level(onStep(atS) - 0.005)).toBeLessThan(0.7 / 3);
      expect(level(onStep(atS) + 0.005)).toBeLessThan(0.7 / 3);
    });
  });

  it('gives sixteenths at 125 BPM, 0.12 s apart, these numbers', () => {
    const level = kickOf(...[0, 1, 2, 3].map((i) => note(1 + i * 0.12, 0.12, null)));
    // 0.1 s after its head a note has sunk by a tenth, and the notch leaves 0.15 of that.
    expect(level(1.21)).toBeCloseTo(0.93, 6);
    expect(level(1.225)).toBeCloseTo(0.915 * 0.575, 6);
    expect(level(1.24)).toBeCloseTo(0.135, 6);
    expect(level(1.26)).toBeCloseTo(1, 6);
    expect(level(1.36)).toBeCloseTo(0.135, 6);
    // Nothing follows the last one, so it ends as a note alone does.
    expect(level(1.48)).toBeCloseTo(0.9, 6);
  });

  it('makes one stroke of two notes that begin at the same moment', () => {
    const one = kickOf(note(2, 1, null));
    const two = kickOf(note(2, 1, null, 0.5), note(2, 1, null), note(2.002, 0.3, null, 0.8));
    for (let timeS = 1.9; timeS < 3.2; timeS += 0.005) expect(two(timeS)).toBe(one(timeS));
  });

  it('makes one stroke of a flam, whose second note comes before the first head has a gap', () => {
    const one = kickOf(note(2, 1, null));
    const flam = kickOf(note(2, 1, null), note(2.03, 1, null, 0.5));
    for (let timeS = 1.9; timeS < 3.03; timeS += 0.005) expect(flam(timeS)).toBe(one(timeS));
  });

  it('makes two strokes of notes 0.05 s apart, a head and a gap for each', () => {
    const level = kickOf(note(2, 1, null), note(2.05, 1, null));
    expect(level(2.02)).toBeCloseTo(1, 6);
    // The first has sunk for 0.03 s by then.
    expect(level(2.05)).toBeCloseTo(0.97 * 0.15, 6);
    expect(level(2.07)).toBeCloseTo(1, 6);
  });

  it('shows every other stroke of a roll that is too fast for a gap each', () => {
    const level = kickOf(...[0, 1, 2, 3, 4].map((i) => note(2 + i * 0.04, 0.04, null)));
    expect([2.02, 2.1, 2.18].map(level).map((each) => Math.round(each * 100) / 100)).toEqual([
      1, 1, 1,
    ]);
    expect(level(2.08)).toBeLessThan(1 / 3);
    expect(level(2.16)).toBeLessThan(1 / 3);
  });

  it('cuts no notch into a strand that is silent, nor into another strand', () => {
    const tune = part('lead', 'tune', [note(1, 3, 60), note(2, 0.5, 72), note(6, 1, 72)]);
    const strands = new Strands(sheetOf([tune]));
    expect(strands.levelAt(4, 2)).toBeCloseTo(0.8, 6);
    expect(strands.levelAt(7, 2)).toBe(0);
    expect(strands.levelAt(7, 5.99)).toBe(0);
    expect(strands.levelAt(7, 6.02)).toBeCloseTo(1, 6);
  });

  it('cuts into the end of a note that is still fading', () => {
    // The first is at 0.96 when it ends at 2.06, and half gone at 2.1, where the next begins.
    const level = kickOf(note(2, 0.06, null), note(2.1, 0.06, null));
    expect(level(2.07)).toBeCloseTo(0.96 * 0.875, 6);
    expect(level(2.1)).toBeCloseTo(0.48 * 0.15, 6);
    expect(level(2.12)).toBeCloseTo(1, 6);
  });

  it('takes notes of two parts that lie on one strand together', () => {
    const pad = part('pad', 'chords', [note(1, 2, 48, 0.5), note(1, 2, 72, 0.5)]);
    const bass = part('sub', 'bass', [note(1, 2, 30, 0.2), note(1, 2, 40, 1)]);
    const strands = new Strands(sheetOf([pad, bass]));
    // The high note of the bass and the low one of the chords are both on strand 2.
    expect(strands.levelAt(2, 2)).toBeCloseTo(0.8, 6);
    expect(strands.levelAt(1, 2)).toBeCloseTo(0.16, 6);
  });
});

describe('outside the song', () => {
  // The note begins before the song and another rings on after its end.
  const strands = new Strands(
    sheetOf([part('kick', 'kick', [note(-1, 2, null), note(9, 5, null, 0.5)])]),
  );

  it('is 0 before its start and after its end', () => {
    expect(strands.levelAt(0, -0.001)).toBe(0);
    expect(strands.levelAt(0, 10.001)).toBe(0);
    expect(strands.levelAt(0, -100)).toBe(0);
    expect(strands.levelAt(0, 1e9)).toBe(0);
  });

  it('shows the part of a note that is inside', () => {
    expect(strands.levelAt(0, 0)).toBeCloseTo(0.8, 6);
    expect(strands.levelAt(0, 1)).toBeCloseTo(0.8, 6);
    expect(strands.levelAt(0, 9.999)).toBeCloseTo(0.4, 6);
    expect(strands.levelAt(0, 10)).toBeCloseTo(0.4, 6);
  });

  it('is 0 on a strand that there is not, and at a time that is none', () => {
    for (const strand of [-1, 12, 1.5, NaN]) expect(strands.levelAt(strand, 0.5)).toBe(0);
    expect(strands.levelAt(0, NaN)).toBe(0);
  });

  it('reads up to the end of a song whose length is not a whole step', () => {
    const odd = new Strands(
      sheetOf([part('kick', 'kick', [note(1, 9, null)])], { lengthS: 3.1234 }),
    );
    expect(odd.levelAt(0, 3.1234)).toBeCloseTo(0.8, 6);
    expect(odd.levelAt(0, 3.1235)).toBe(0);
  });

  it('takes a song without length or parts', () => {
    const none = new Strands(sheetOf([], { lengthS: 0 }));
    expect(none.levelAt(0, 0)).toBe(0);
  });
});

describe('fullnessAt and tensionAt', () => {
  const strands = new Strands(
    sheetOf([], {
      fullness: [
        [2, 0.2],
        [4, 0.6],
        [8, 1],
      ],
      tension: [
        [0, 0],
        [6, 0.9],
        [6, 0.1],
        [8, 0.1],
      ],
    }),
  );

  it.each([
    [-5, 0.2],
    [0, 0.2],
    [2, 0.2],
    [3, 0.4],
    [4, 0.6],
    [5, 0.7],
    [7, 0.9],
    [8, 1],
    [30, 1],
  ])('fullness at %d s is %d', (timeS, share) => {
    expect(strands.fullnessAt(timeS)).toBeCloseTo(share, 12);
  });

  it.each([
    [2, 0.3],
    [5.9, 0.885],
    [6, 0.1],
    [7, 0.1],
  ])('tension at %d s is %d, with a step at 6 s', (timeS, share) => {
    expect(strands.tensionAt(timeS)).toBeCloseTo(share, 12);
  });

  it('holds the one point that a curve has', () => {
    const flat = new Strands(sheetOf([], { fullness: [[3, 0.35]], tension: [[3, 0.65]] }));
    expect([0, 3, 9].map((timeS) => flat.fullnessAt(timeS))).toEqual([0.35, 0.35, 0.35]);
    expect([0, 3, 9].map((timeS) => flat.tensionAt(timeS))).toEqual([0.65, 0.65, 0.65]);
  });

  it('is full and without tension where the sheet does not say', () => {
    const plain = new Strands(sheetOf([]));
    expect([plain.fullnessAt(5), plain.tensionAt(5)]).toEqual([1, 0]);
  });
});

describe('beatAt', () => {
  const strands = new Strands(sheetOf([], { bpm: 120, firstBeatS: 0.5 }));

  it.each([
    [0.5, 0],
    [1, 1],
    [2.5, 4],
    [2.75, 4.5],
    [0, -1],
    [-1.5, -4],
  ])('at %d s is beat %d', (timeS, beat) => {
    expect(strands.beatAt(timeS)).toBeCloseTo(beat, 12);
  });

  it('follows the tempo of the sheet', () => {
    expect(new Strands(sheetOf([], { bpm: 90 })).beatAt(4)).toBeCloseTo(6, 12);
  });
});

describe('chordAt', () => {
  const chords = [
    { atS: 0.5, notes: [48, 55, 60] },
    { atS: 2, notes: [45, 52, 57] },
    { atS: 4, notes: [] },
    { atS: 6, notes: [43, 50, 55] },
  ];
  const strands = new Strands(sheetOf([], { chords }));

  it.each([
    [0.5, 0],
    [1.999, 0],
    [2, 1],
    [3, 1],
    [4, 2],
    [5.9, 2],
    [6, 3],
    [100, 3],
  ])('at %d s is chord %i', (timeS, index) => {
    expect(strands.chordAt(timeS)).toBe(chords[index]);
  });

  it('is none before the first chord, and in a sheet without chords', () => {
    expect(strands.chordAt(0.499)).toBeNull();
    expect(new Strands(sheetOf([])).chordAt(5)).toBeNull();
  });
});

describe('a whole song', () => {
  const LENGTH_S = 360;
  const NOTES = 5000;

  /** 5,000 notes in 6 minutes: fast drums, a bass, chords of four held notes, a tune and a voice. */
  function wholeSong(count = NOTES, lengthS = LENGTH_S): Sheet {
    const random = seededRandom(7);
    const shares: readonly [string, Role, number, number][] = [
      ['kick', 'kick', 0.16, 0.05],
      ['snare', 'drum', 0.08, 0.05],
      ['hat', 'cymbal', 0.3, 0.02],
      ['sub', 'bass', 0.14, 0.4],
      ['pad', 'chords', 0.12, 6],
      ['lead', 'tune', 0.12, 0.3],
      ['words', 'voice', 0.08, 1.2],
    ];
    const parts = shares.map(([name, role, share, lengthS]) => {
      const hasPitch = !['kick', 'drum', 'cymbal'].includes(role);
      const notes = Array.from({ length: Math.round(share * count) }, () =>
        note(
          random() * LENGTH_S,
          lengthS * (0.5 + random()),
          hasPitch ? 36 + random() * 48 : null,
          0.3 + 0.7 * random(),
        ),
      );
      return part(name, role, notes);
    });
    return sheetOf(parts, { lengthS });
  }

  /** The best of five times, which a busy machine spoils least: one quiet run is enough. */
  function bestMs(work: () => unknown): number {
    let best = Infinity;
    for (let time = 0; time < 5; time++) {
      const startMs = performance.now();
      work();
      best = Math.min(best, performance.now() - startMs);
    }
    return best;
  }

  it('is worked out and read in a time that only a fault makes long', () => {
    const sheet = wholeSong();
    expect(sheet.parts.reduce((sum, each) => sum + each.notes.length, 0)).toBe(NOTES);
    const strands = new Strands(sheet);
    const buildMs = bestMs(() => new Strands(sheet));

    // What the figure asks for one picture, about ten times over: every strand at times shortly before.
    let sum = 0;
    const readMs = bestMs(() => {
      for (let ask = 0; ask < 100_000; ask++)
        sum += strands.levelAt(ask % STRAND_COUNT, 200 - (ask % 600) / 1000);
    });

    expect(sum).toBeGreaterThan(0);
    // Measured here: 11 ms to work it out, against the 100 ms that a picture may wait, and 1 ms to read.
    // The limits are a hundred times that, so no busy machine reaches them, only a loop that hangs. What
    // a slower fault would cost is held by the next test, which compares two times of the same machine.
    expect(buildMs).toBeLessThan(2000);
    expect(readMs).toBeLessThan(2000);
  });

  it('takes no longer for a longer song, and ten times as long for ten times the notes', () => {
    const usualMs = bestMs(() => new Strands(wholeSong()));
    // The same notes in a song of an hour. Measured here: as long as in one of 6 minutes. Work for each
    // note that went over the whole song would take ten times as long.
    const hour = wholeSong(NOTES, 3600);
    expect(bestMs(() => new Strands(hour))).toBeLessThan(4 * usualMs + 20);
    // 50,000 notes in the 6 minutes. Measured here: ten times as long. Work for each note that went
    // over all the others would take a hundred times as long.
    const crowded = wholeSong(10 * NOTES);
    expect(bestMs(() => new Strands(crowded))).toBeLessThan(40 * usualMs + 20);
  });

  it('never leaves 0 to 1', () => {
    const strands = new Strands(wholeSong());
    for (let strand = 0; strand < STRAND_COUNT; strand++) {
      for (let timeS = 0; timeS <= LENGTH_S; timeS += 0.0173) {
        const level = strands.levelAt(strand, timeS);
        expect(level >= 0 && level <= 1).toBe(true);
      }
    }
  });
});

describe('a sheet at the bounds that asSheet allows', () => {
  // The fastest tempo, the first beat and notes as far outside as they may be, the lowest and the highest note.
  const strands = new Strands(
    asSheet({
      title: 'Bounds',
      bpm: 400,
      beatsPerBar: 32,
      firstBeatS: -10,
      lengthS: 10,
      parts: [
        {
          name: 'lead',
          role: 'tune',
          notes: [
            { atS: -10, lengthS: 3600, midi: 0, strength: 1e308 },
            { atS: 20, lengthS: 3600, midi: 127, strength: -1e308 },
            { atS: 5, lengthS: 0, midi: 127, strength: 0.5 },
          ],
        },
      ],
      fullness: [
        [-10, 0],
        [20, 1],
      ],
      tension: [],
      chords: [{ atS: -10, notes: [0, 127] }],
    }),
  );

  it('gives numbers everywhere', () => {
    for (const timeS of [-1e308, -10, 0, 5, 5.02, 10, 20, 1e308]) {
      for (let strand = 0; strand < STRAND_COUNT; strand++)
        expect(Number.isFinite(strands.levelAt(strand, timeS))).toBe(true);
      expect(Number.isFinite(strands.fullnessAt(timeS))).toBe(true);
      expect(Number.isFinite(strands.tensionAt(timeS))).toBe(true);
    }
    expect([strands.beatAt(-10), strands.beatAt(0), strands.beatAt(10)].map(Math.round)).toEqual([
      0, 67, 133,
    ]);
  });

  it('draws them as any others', () => {
    expect(strands.levelAt(4, 5)).toBeCloseTo(0.8, 6);
    expect(strands.levelAt(7, 5.02)).toBeCloseTo(0.5, 6);
    expect(strands.fullnessAt(5)).toBeCloseTo(0.5, 12);
    expect(strands.chordAt(0)?.notes).toEqual([0, 127]);
  });
});
