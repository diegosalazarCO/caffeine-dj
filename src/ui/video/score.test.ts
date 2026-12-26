import { describe, expect, it } from 'vitest';
import type { Part } from '../../core/sheet/sheet.ts';
import { Strands } from '../../core/sheet/strands.ts';
import {
  heightOf,
  linesOf,
  MOST_LINES,
  newMoment,
  rangeOf,
  readingsOf,
  THREAD_S,
  type Moment,
} from './score.ts';
import { BAR_S, note, partOf, sheetOf } from './testing.ts';

const readingsFor = (...parts: Part[]) => readingsOf(linesOf(new Strands(sheetOf(parts))), BAR_S);
const at = (reading: ReturnType<typeof readingsFor>[number], timeS: number): Moment => {
  const moment = newMoment();
  reading.at(timeS, moment);
  return moment;
};
/** For how long a line shows nearly all of a note between two times, in seconds. */
const openS = (reading: ReturnType<typeof readingsFor>[number], fromS: number, toS: number) => {
  let seconds = 0;
  for (let timeS = fromS; timeS < toS; timeS += 0.005)
    if (at(reading, timeS).body > 0.9) seconds += 0.005;
  return seconds;
};

describe('a line of the score', () => {
  const [tune] = readingsFor(
    partOf('tune', [note(1, 0.1, 60), note(1.5, 1, 64), note(3, 0.1, 62), note(8, 0.1, 67)]),
  );

  it('lies flat at the pitch of a note while it sounds', () => {
    for (const timeS of [1.6, 2, 2.4])
      expect(at(tune!, timeS)).toMatchObject({ midi: 64, body: 1 });
  });

  it('shows a held note for longer than a hit, and both with round ends', () => {
    expect(openS(tune!, 0.9, 1.2)).toBeGreaterThan(0.03);
    expect(openS(tune!, 0.9, 1.2)).toBeLessThan(0.1);
    expect(openS(tune!, 1.4, 2.6)).toBeGreaterThan(0.85);
    expect(at(tune!, 1.5).body).toBe(0);
    expect(at(tune!, 2.5).body).toBe(0);
  });

  it('glides from one note to the next as a thread, and never back', () => {
    let last = 60;
    for (let timeS = 1.1; timeS <= 1.5; timeS += 0.01) {
      const { there, body, midi } = at(tune!, timeS);
      expect(there).toBe(1);
      expect(body).toBeLessThan(0.01);
      expect(midi).toBeGreaterThanOrEqual(last);
      last = midi;
    }
    expect(at(tune!, 1.3).midi).toBeCloseTo(62, 1);
    expect(last).toBeCloseTo(64, 1);
  });

  it('ends where it rests for more than a bar, and begins again before its next note', () => {
    expect(at(tune!, 3.1 + THREAD_S + 0.01).there).toBe(0);
    expect(at(tune!, 5.5).there).toBe(0);
    expect(at(tune!, 8 - THREAD_S - 0.01).there).toBe(0);
    expect(at(tune!, 8 - 0.4 * THREAD_S).there).toBe(1);
    expect(tune!.isThere(4, 7)).toBe(false);
    expect(tune!.isThere(4, 7.8)).toBe(true);
    expect(tune!.isThere(3.3, 3.4)).toBe(true);
  });

  it('keeps a place while it rests, so that a cable through it comes from nowhere else', () => {
    expect(at(tune!, 4).midi).toBe(62);
    expect(at(tune!, 7).midi).toBe(67);
    expect(at(tune!, 0.2).midi).toBe(60);
    expect(at(tune!, 20).midi).toBe(67);
  });

  it('gives the same answer whichever way the time goes', () => {
    const forward = [0.5, 1.05, 1.3, 2, 3.2, 7.8].map((timeS) => ({ ...at(tune!, timeS) }));
    const back = [7.8, 3.2, 2, 1.3, 1.05, 0.5].map((timeS) => ({ ...at(tune!, timeS) }));
    expect(back.reverse()).toEqual(forward);
  });
});

describe('a part that plays several notes at once', () => {
  const chord = (atS: number, ...pitches: number[]) => pitches.map((midi) => note(atS, 1.8, midi));
  const readings = readingsFor(
    partOf('chords', [...chord(0, 60, 64, 67), ...chord(2, 62, 65, 69), ...chord(4, 59, 62, 67)]),
  );

  it('has a line for each note, the lowest first, and they never cross', () => {
    expect(readings).toHaveLength(3);
    for (let timeS = 0.1; timeS < 5.8; timeS += 0.05) {
      const heights = readings.map((reading) => at(reading, timeS).midi);
      expect(heights).toEqual([...heights].sort((a, b) => a - b));
    }
    expect(readings.map((reading) => at(reading, 3).midi)).toEqual([62, 65, 69]);
  });

  it('never has more lines than four', () => {
    const many = readingsFor(partOf('chords', chord(0, 48, 52, 55, 59, 62, 66)));
    expect(many).toHaveLength(MOST_LINES);
  });

  it('lets a line that comes later branch off the first one, and go back to it', () => {
    const [low, high] = readingsFor(partOf('chords', [note(0, 6, 60), note(2, 1, 72)]));
    expect(at(high!, 2 - THREAD_S).midi).toBeCloseTo(60);
    expect(at(high!, 2.5).midi).toBe(72);
    expect(at(high!, 3 + THREAD_S).midi).toBeCloseTo(60);
    expect(at(low!, 2.5).midi).toBe(60);
  });

  it('goes into the body at the strand on which it sounds for the longest', () => {
    const strands = new Strands(sheetOf([partOf('tune', [note(0, 0.1, 50), note(1, 3, 70)])]));
    const [line] = linesOf(strands);
    expect(line!.strand).toBe(line!.notes[1]!.strand);
    expect(line!.notes[0]!.strand).not.toBe(line!.strand);
  });
});

describe('a part with more to play than one line holds', () => {
  const linesFor = (...parts: Part[]) => linesOf(new Strands(sheetOf(parts)));
  const lengthsOf = (lines: ReturnType<typeof linesFor>) =>
    lines.flatMap(({ notes }) => notes.map(({ atS, endS }) => Number((endS - atS).toFixed(3))));

  it('keeps the lowest and the highest note of a chord that has more notes than lines', () => {
    const [chord] = [[48, 52, 55, 59, 62, 66].map((midi) => note(0, 1, midi))];
    const lines = linesFor(partOf('chords', chord));
    expect(lines.map(({ notes }) => notes[0]!.midi)).toEqual([48, 55, 59, 66]);
  });

  it('cuts no note short while the part may have another line', () => {
    // Each note sounds on while the next begins, for four tenths of its length.
    const held = Array.from({ length: 12 }, (_, i) => note(0.6 * i, 1, 60 + (i % 3)));
    const lines = linesFor(partOf('voice', held));
    expect(lines.length).toBeGreaterThan(1);
    expect(lengthsOf(lines)).toEqual(new Array(12).fill(1));
  });

  it('takes a line that is over before it cuts another short', () => {
    // Two lines are there. The third note finds the low one over, and the high one in the middle of its note.
    const lines = linesFor(partOf('chords', [note(0, 1, 50), note(0, 2.4, 70), note(1.4, 1, 69)]));
    expect(lines).toHaveLength(2);
    expect(lines[0]!.notes.map(({ midi }) => midi)).toEqual([50, 69]);
    expect(lengthsOf(lines)).toEqual([1, 1, 2.4]);
  });

  it('keeps a voice that holds each note a little into the next on one line', () => {
    const legato = Array.from({ length: 12 }, (_, i) => note(0.95 * i, 1, 60 + (i % 3)));
    const lines = linesFor(partOf('voice', legato));
    expect(lines).toHaveLength(1);
    expect(lines[0]!.notes).toHaveLength(12);
  });

  it('holds the notes of four full lines, and leaves out one that comes in their middle', () => {
    const lines = linesFor(
      partOf('chords', [...[50, 55, 60, 65].map((midi) => note(0, 4, midi)), note(1, 1, 70)]),
    );
    expect(lengthsOf(lines)).toEqual([4, 4, 4, 4]);
  });
});

describe('what keeps time', () => {
  it('shows every hit, though each is written longer than the next is away: a hit ends the one before', () => {
    const hats = Array.from({ length: 200 }, (_, i) => note(0.125 * i, 0.5));
    const [line, ...others] = linesOf(new Strands(sheetOf([partOf('cymbal', hats)])));
    expect(others).toHaveLength(0);
    expect(line!.notes).toHaveLength(200);
    line!.notes.slice(0, -1).forEach(({ atS, endS }, i) => {
      expect(atS).toBe(0.125 * i);
      expect(endS).toBe(0.125 * (i + 1));
    });
    const [reading] = readingsOf([line!], BAR_S);
    for (let i = 0; i < 199; i++) {
      expect(at(reading!, 0.125 * i + 0.06).body).toBe(1);
      expect(at(reading!, 0.125 * (i + 1)).body).toBe(0);
    }
  });

  it('has a lane and no height, whatever its notes say, and stays out of the range', () => {
    const lines = linesOf(
      new Strands(sheetOf([partOf('drum', [note(0, 0.1, 100)]), partOf('tune', [note(0, 1, 60)])])),
    );
    expect(lines.map(({ isLane }) => isLane)).toEqual([true, false]);
    expect(lines[0]!.notes[0]!.midi).toBeNull();
    expect(rangeOf(lines)).toEqual({ low: 58, high: 63 });
  });

  it('has one line, without a pitch, and a hit over a hit is one hit', () => {
    const [kick, ...others] = readingsFor(
      partOf('kick', [note(1, 0.1), note(1, 0.1), note(1.5, 0.1)]),
    );
    expect(others).toHaveLength(0);
    expect(kick!.line.notes).toHaveLength(2);
    expect(at(kick!, 1.05)).toMatchObject({ midi: 0, there: 1 });
  });
});

describe('a note without a pitch in a part that sings', () => {
  it('gives a voice that only speaks a lane, on which every word shows', () => {
    const words = Array.from({ length: 20 }, (_, i) => note(0.3 * i, 0.5));
    const lines = linesOf(new Strands(sheetOf([partOf('voice', words)])));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ isLane: true, role: 'voice' });
    expect(lines[0]!.notes).toHaveLength(20);
  });

  it('is drawn where the part is just then: at the pitch before it, or at the first there is', () => {
    const [line] = linesOf(
      new Strands(
        sheetOf([
          partOf('voice', [note(0, 0.5), note(1, 0.5, 64), note(2, 0.5), note(3, 0.5, 67)]),
        ]),
      ),
    );
    expect(line!.isLane).toBe(false);
    expect(line!.notes.map(({ midi }) => midi)).toEqual([64, 64, 64, 67]);
  });
});

describe('the range of a score', () => {
  it('holds nearly all notes with some air, and puts one that strays at the edge', () => {
    const pitches = [20, ...Array.from({ length: 38 }, (_, i) => 50 + (i % 20)), 110];
    const lines = linesOf(
      new Strands(
        sheetOf([
          partOf(
            'tune',
            pitches.map((midi, i) => note(i / 4, 0.2, midi)),
          ),
        ]),
      ),
    );
    const range = rangeOf(lines);
    expect(range).toEqual({ low: 48, high: 71 });
    expect(heightOf(20, range)).toBe(0);
    expect(heightOf(110, range)).toBe(1);
    expect(heightOf(59.5, range)).toBe(0.5);
  });

  it('has a range even when nothing has a pitch', () => {
    const range = rangeOf(linesOf(new Strands(sheetOf([partOf('kick', [note(1, 0.1)])]))));
    expect(range.high).toBeGreaterThan(range.low);
  });
});
