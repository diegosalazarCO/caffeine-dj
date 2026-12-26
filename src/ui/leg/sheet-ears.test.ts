import { describe, expect, it } from 'vitest';
import type { Note, Role, Sheet } from '../../core/sheet/sheet.ts';
import { STRAND_COUNT, Strands } from '../../core/sheet/strands.ts';
import { VOICE_COUNT } from './hearing.ts';
import { Passage } from './passage.ts';
import { EMPTY_THRILL, runOf, SheetEars } from './sheet-ears.ts';
import { RUN_S, Song } from './sounds.ts';

const note = (atS: number, lengthS: number, strength = 1): Note => ({
  ...{ atS, lengthS, strength },
  midi: null,
});

/** A song of 20 seconds at 120 BPM, in which one part plays these notes. */
const sheetOf = (role: Role, notes: readonly Note[], more: Partial<Sheet> = {}): Sheet => ({
  ...{ title: 'Test', bpm: 120, beatsPerBar: 4, firstBeatS: 0, lengthS: 20 },
  parts: [{ name: role, role, notes }],
  ...{ fullness: [], tension: [], chords: [] },
  ...more,
});

const earsAt = (timeS: number, sheet: Sheet): SheetEars => {
  const ears = new SheetEars(new Strands(sheet));
  ears.timeS = timeS;
  return ears;
};

/** How much a passage that hears this thrill lets a voice count, and how far it swings a cable. */
function passageOf(thrill: number) {
  const passage = new Passage();
  passage.hear(thrill, 1 / 60);
  return { counts: passage.countsAgo(0), swings: passage.swingsAgo(0) };
}

it('has a strand for each voice of the figure', () => {
  expect(STRAND_COUNT).toBe(VOICE_COUNT);
});

describe('a note', () => {
  const KICK = 0;
  const sheet = sheetOf('kick', [note(4, 0.1)]);
  const strands = new Strands(sheet);

  it('is at the top of a limb at the very time it sounds', () => {
    for (const timeS of [3.99, 4, 4.01, 4.03, 4.1, 4.2])
      expect(earsAt(timeS, sheet).level(KICK, 0)).toBe(strands.levelAt(KICK, timeS));
    expect(earsAt(4.03, sheet).level(KICK, 0)).toBeGreaterThan(0.9);
  });

  it('is at the end of the limb a bar later, on the beat', () => {
    expect(runOf(sheet)).toBe(2);
    expect(earsAt(6.03, sheet).level(KICK, RUN_S)).toBeCloseTo(strands.levelAt(KICK, 4.03), 6);
    expect(earsAt(5.03, sheet).level(KICK, RUN_S / 2)).toBeGreaterThan(0.9);
    // Half a second after it began, where a sound that is heard would be at the toes, it is a quarter of the way.
    expect(earsAt(4.53, sheet).level(KICK, RUN_S)).toBe(0);
    expect(earsAt(4.53, sheet).level(KICK, RUN_S / 4)).toBeGreaterThan(0.9);
  });

  it('is on no other strand, and nowhere outside the song', () => {
    const ears = earsAt(4.03, sheet);
    for (let voice = 1; voice < VOICE_COUNT; voice++) expect(ears.level(voice, 0)).toBe(0);
    expect(earsAt(0.2, sheet).level(KICK, RUN_S)).toBe(0);
    expect(earsAt(25, sheet).level(KICK, 0)).toBe(0);
  });
});

describe('the time down a limb', () => {
  it.each([
    { bpm: 120, beatsPerBar: 4, runS: 2, what: 'a bar' },
    { bpm: 122.5, beatsPerBar: 4, runS: 240 / 122.5, what: 'a bar' },
    { bpm: 160, beatsPerBar: 4, runS: 1.5, what: 'a bar of a fast song' },
    { bpm: 60, beatsPerBar: 4, runS: 2, what: 'half a bar of a slow song' },
    { bpm: 180, beatsPerBar: 3, runS: 2, what: 'two bars of a fast waltz' },
  ])('is $what at $bpm BPM', ({ bpm, beatsPerBar, runS }) => {
    expect(runOf({ bpm, beatsPerBar })).toBeCloseTo(runS, 9);
  });

  it('is never much shorter or longer than the eye can read', () => {
    for (let bpm = 40; bpm <= 240; bpm += 7)
      for (const beatsPerBar of [3, 4, 5, 6, 7]) {
        const runS = runOf({ bpm, beatsPerBar });
        expect(runS).toBeGreaterThan(1.4);
        expect(runS).toBeLessThan(2.9);
      }
  });
});

describe('how full the passage is', () => {
  const emptyThenFull = { fullness: [[0, 0] as const, [10, 0] as const, [10, 1] as const] };
  const sheet = sheetOf('tune', [note(4, 0.1, 0.7), note(14, 0.1, 0.7)], emptyThenFull);

  it('goes from never calm to as loud as can be', () => {
    expect(earsAt(4, sheet).thrill()).toBe(EMPTY_THRILL);
    expect(earsAt(14, sheet).thrill()).toBe(1);
    expect(earsAt(4, sheetOf('tune', [])).thrill()).toBe(1);
  });

  it('lets one part alone count in the emptiest passage, where a heard one would count a sixth', () => {
    expect(passageOf(0.3).counts).toBeCloseTo(0.16, 6);
    expect(passageOf(EMPTY_THRILL).counts).toBeGreaterThan(0.6);
    expect(passageOf(1).counts).toBe(1);
  });

  it('still swings a cable further in a full passage', () => {
    expect(passageOf(1).swings).toBeGreaterThan(1.6 * passageOf(EMPTY_THRILL).swings);
  });

  it('shows a lone note on its cable with more than half of what it has in a full passage', () => {
    const levelOf = (timeS: number) => {
      const song = new Song();
      const ears = earsAt(timeS, sheet);
      song.hear(ears, 0, 1, 1 / 60);
      return Math.max(...song.levels);
    };
    const [alone, full] = [levelOf(4.03), levelOf(14.03)];
    expect(full).toBeGreaterThan(0.65);
    expect(alone).toBeGreaterThan(0.6 * full);
    expect(alone).toBeLessThan(full);
  });
});
