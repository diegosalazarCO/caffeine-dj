import { describe, expect, it } from 'vitest';
import type { Note, Role, Sheet } from '../../core/sheet/sheet.ts';
import { STRAND_COUNT, Strands } from '../../core/sheet/strands.ts';
import { VOICE_COUNT } from './hearing.ts';
import { Passage } from './passage.ts';
import { EMPTY_THRILL, runOf, SheetEars } from './sheet-ears.ts';
import { PLACES, ROWS } from './shape.ts';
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

describe('a note that is seen in a score first', () => {
  const KICK = 0;
  const LATE_S = 0.5;
  const sheet = sheetOf('kick', [note(4, 0.1)]);
  const strands = new Strands(sheet);
  const lateAt = (timeS: number): SheetEars => {
    const ears = new SheetEars(strands, LATE_S);
    ears.timeS = timeS;
    return ears;
  };

  it('is at the top of a limb so long after it has sounded, and no sooner', () => {
    for (const timeS of [4, 4.03, 4.2, 4.45]) expect(lateAt(timeS).level(KICK, 0)).toBe(0);
    for (const timeS of [4.5, 4.51, 4.53, 4.6])
      expect(lateAt(timeS).level(KICK, 0)).toBe(strands.levelAt(KICK, timeS - LATE_S));
    expect(lateAt(4.53).level(KICK, 0)).toBeGreaterThan(0.9);
    // And a bar later at the end of the limb, as late.
    expect(lateAt(6.53).level(KICK, RUN_S)).toBeCloseTo(strands.levelAt(KICK, 4.03), 6);
  });

  it('still gives its blow when it sounds', () => {
    for (const timeS of [3.99, 4, 4.01, 4.03, 4.1, 4.53])
      expect(lateAt(timeS).blow(KICK, 0)).toBe(strands.levelAt(KICK, timeS));
    expect(lateAt(4.03).blow(KICK, 0)).toBeGreaterThan(0.9);
    expect(lateAt(4.53).blow(KICK, 0)).toBe(0);
  });

  it('comes with the passage that it sounded in', () => {
    const emptyThenFull = { fullness: [[0, 0] as const, [10, 0] as const, [10, 1] as const] };
    const ears = new SheetEars(new Strands(sheetOf('kick', [], emptyThenFull)), LATE_S);
    ears.timeS = 10.2;
    expect(ears.thrill()).toBe(EMPTY_THRILL);
    ears.timeS = 10.6;
    expect(ears.thrill()).toBe(1);
  });

  it('is not late at all in a film without a score, where a blow is what is seen', () => {
    for (const timeS of [3.99, 4.01, 4.03, 4.2])
      expect(earsAt(timeS, sheet).blow(KICK, 0)).toBe(earsAt(timeS, sheet).level(KICK, 0));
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

describe('on its way down a limb', () => {
  const KICK = 0;
  /** An empty passage until 10 s, and the fullest one from then on. */
  const fullness: Sheet['fullness'] = [
    [0, 0],
    [9.99, 0],
    [10, 1],
  ];
  /** The levels of the kick down the limb at `timeS`, of a song that was heard from 6 s on in the steps of a screen. */
  function levelsAt(timeS: number, sheet: Sheet): Float32Array {
    const ears = earsAt(6, sheet);
    const song = new Song();
    for (let step = 1; 6 + step / 60 <= timeS + 1e-9; step++) {
      ears.timeS = 6 + step / 60;
      song.hear(ears, 0, 1, 1 / 60);
    }
    return song.levels.slice(KICK * ROWS, (KICK + 1) * ROWS);
  }
  const rowAt = (place: number) => PLACES.findIndex((s) => s >= place);
  const run = runOf({ bpm: 120, beatsPerBar: 4 });

  it('a note keeps the fullness of the moment it sounded', () => {
    // It began in the empty passage, and is half way down when the song has long been full.
    const early = levelsAt(9.6 + run / 2, sheetOf('kick', [note(9.5, 0.3)], { fullness }));
    const late = levelsAt(11.6 + run / 2, sheetOf('kick', [note(11.5, 0.3)], { fullness }));
    const row = rowAt(0.5);
    expect(late[row]).toBeGreaterThan(0.6);
    expect(early[row]! / late[row]!).toBeCloseTo(passageOf(EMPTY_THRILL).counts, 1);
    // A note at the top has the fullness of now.
    expect(levelsAt(10.6, sheetOf('kick', [note(10.5, 0.3)], { fullness }))[0]).toBeCloseTo(
      late[row]!,
      1,
    );
  });

  it('a change of fullness runs down as fast as the notes', () => {
    // A note that is held through the change: full above the place where the change is, and empty below it.
    const levels = levelsAt(10 + run / 2, sheetOf('kick', [note(8, 6)], { fullness }));
    const [above, below] = [levels[rowAt(0.3)]!, levels[rowAt(0.7)]!];
    expect(below / above).toBeCloseTo(passageOf(EMPTY_THRILL).counts, 1);
  });
});
