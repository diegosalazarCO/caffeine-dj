import { describe, expect, it } from 'vitest';
import { roleOf, sheetOf, type SketchPlan } from './sketch-sheet.ts';

const note = (atS: number, midi: number | null = 60, lengthS = 0.25, strength?: number) => ({
  ...{ atS, lengthS, midi },
  ...(strength === undefined ? {} : { strength }),
});

const plan: SketchPlan = {
  ...{ bpm: 120, beatsPerBar: 4, barS: 2, lengthS: 16, firstS: 0.5 },
  form: [
    { fromS: 0, toS: 8, lufs: -24 },
    { fromS: 8, toS: 16, lufs: -16 },
  ],
  drums: ['kick', 'hats', 'knocks'],
  voices: ['he', 'crowd tune'],
  chords: [{ fromS: 0, notes: [45, 52, 57] }],
  notes: {
    kick: [note(0, 36, 0.1), note(0.5, 36, 0.1)],
    hats: [note(0.25, 42, 0.05)],
    knocks: [note(1, 50)],
    sub: [note(0, 33, 2)],
    figure: [note(0, 57), note(0.25, 64)],
    he: [note(2, 61.4, 0.8, 1.3)],
    wall: [note(0, 52, 8)],
    empty: [],
  },
};

describe('roleOf', () => {
  it.each([
    ...[['kick', 'kick'] as const, ['hats', 'cymbal'] as const, ['knocks', 'drum'] as const],
    ...[['he', 'voice'] as const, ['crowd tune', 'voice'] as const],
    ...[
      ['sub', 'bass'] as const,
      ['floor sings', 'bass'] as const,
      ['light bass', 'bass'] as const,
    ],
    ...[['figure', 'tune'] as const, ['lead', 'tune'] as const],
    ...[['wall', 'chords'] as const, ['cello', 'chords'] as const, ['guitars', 'chords'] as const],
    // An older plan lists neither its drums nor its voices.
    ...[['snare', 'drum'] as const, ['cymbals', 'cymbal'] as const, ['toms', 'drum'] as const],
    ...[['voice heavy', 'voice'] as const, ['far-words', 'voice'] as const],
  ])('takes %s for %s', (name, role) => {
    expect(roleOf(name, [note(0, 60)], plan)).toBe(role);
  });

  it('takes a layer without a telling name for a bass where it plays low', () => {
    expect(roleOf('heart', [note(0, 31), note(1, 38), note(2, 36)], plan)).toBe('bass');
    expect(roleOf('heart', [note(0, 43), note(1, 38), note(2, 45)], plan)).toBe('chords');
  });
});

describe('sheetOf', () => {
  const sheet = sheetOf('A song', plan);

  it('keeps the time of the song', () => {
    expect(sheet).toMatchObject({ title: 'A song', bpm: 120, beatsPerBar: 4, lengthS: 16 });
    expect(sheet.firstBeatS).toBe(0.5);
    expect(sheet.chords).toEqual([{ atS: 0, notes: [45, 52, 57] }]);
  });

  it('leaves out a layer that plays nothing', () => {
    expect(sheet.parts.map(({ name }) => name)).toEqual([
      ...['kick', 'hats', 'knocks', 'sub', 'figure', 'he', 'wall'],
    ]);
  });

  it('takes the pitch away from drums, and keeps a sung one as it is', () => {
    const notesOf = (name: string) => sheet.parts.find((part) => part.name === name)!.notes;
    expect(notesOf('kick').map(({ midi }) => midi)).toEqual([null, null]);
    expect(notesOf('knocks')[0]!.midi).toBeNull();
    expect(notesOf('he')[0]).toEqual({ atS: 2, lengthS: 0.8, midi: 61.4, strength: 1 });
    expect(notesOf('sub')[0]!.strength).toBe(0.7);
  });

  it('measures how full a passage is against the loudest one', () => {
    expect(sheet.fullness).toEqual([
      ...[[0, 0.5] as const, [7.5, 0.5] as const],
      ...[[8, 1] as const, [15.5, 1] as const],
    ]);
    expect(sheet.tension).toEqual([]);
  });

  it('follows the curve that a whole song was planned with', () => {
    const rows = [
      { bars: [0, 4] as const, intensity: 4, tension: 2 },
      { bars: [4, 8] as const, intensity: 9, tension: 10 },
    ];
    const drawn = sheetOf('A song', plan, { curve: rows });
    // Each row holds until one beat before its end.
    expect(drawn.fullness).toEqual([
      ...[[0, 0.4] as const, [7.5, 0.4] as const],
      ...[[8, 0.9] as const, [15.5, 0.9] as const],
    ]);
    expect(drawn.tension.map(([, share]) => share)).toEqual([0.2, 0.2, 1, 1]);
  });

  it('says what a plan lacks', () => {
    expect(() => sheetOf('A song', { ...plan, notes: undefined })).toThrow(/no notes/);
    expect(() => sheetOf('A song', { ...plan, bpm: 0 })).toThrow(/no bpm/);
    expect(() => sheetOf('A song', { ...plan, notes: { empty: [] } })).toThrow(/No layer/);
  });
});
