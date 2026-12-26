import { describe, expect, it } from 'vitest';
import { asSheet, LONGEST_S, ROLES } from './sheet.ts';

/** A whole small song, as it would come out of a JSON file. */
const good = () => ({
  title: 'Small song',
  bpm: 120,
  beatsPerBar: 4,
  firstBeatS: 0.5,
  lengthS: 8,
  parts: [
    {
      name: 'kick',
      role: 'kick',
      notes: [{ atS: 0.5, lengthS: 0.1, midi: null, strength: 1 }],
    },
    {
      name: 'words',
      role: 'voice',
      notes: [{ atS: 1, lengthS: 2, midi: 62.4, strength: 0.6 }],
    },
  ],
  fullness: [
    [0, 0.2],
    [4, 1],
  ],
  tension: [[0, 0]],
  chords: [
    { atS: 0.5, notes: [48, 55, 60] },
    { atS: 4.5, notes: [] },
  ],
});

/** The good song with one thing changed in it. */
function changed(change: (sheet: any) => void): unknown {
  const sheet = good();
  change(sheet);
  return sheet;
}

describe('asSheet', () => {
  it('gives good data back as it is', () => {
    expect(asSheet(good())).toEqual(good());
  });

  it('takes a song through JSON and back', () => {
    expect(asSheet(JSON.parse(JSON.stringify(good())))).toEqual(good());
  });

  it('takes a song without parts, points or chords', () => {
    const empty = { ...good(), parts: [], fullness: [], tension: [], chords: [] };
    expect(asSheet(empty)).toEqual(empty);
  });

  it.each(ROLES)('knows the role %s', (role) => {
    expect(asSheet(changed((sheet) => (sheet.parts[0].role = role))).parts[0]!.role).toBe(role);
  });

  it('takes a song of exactly an hour', () => {
    expect(asSheet(changed((sheet) => (sheet.lengthS = LONGEST_S))).lengthS).toBe(3600);
  });

  it('takes every number at its bounds', () => {
    const atBounds =
      (change: (sheet: any) => void): (() => unknown) =>
      () =>
        asSheet(changed(change));
    expect(atBounds((sheet) => (sheet.bpm = 20))).not.toThrow();
    expect(atBounds((sheet) => (sheet.bpm = 400))).not.toThrow();
    expect(atBounds((sheet) => (sheet.beatsPerBar = 1))).not.toThrow();
    expect(atBounds((sheet) => (sheet.beatsPerBar = 32))).not.toThrow();
    expect(atBounds((sheet) => (sheet.firstBeatS = -8))).not.toThrow();
    expect(atBounds((sheet) => (sheet.firstBeatS = 16))).not.toThrow();
    expect(atBounds((sheet) => (sheet.parts[0].notes[0].atS = -8))).not.toThrow();
    expect(atBounds((sheet) => (sheet.parts[0].notes[0].atS = 16))).not.toThrow();
    expect(atBounds((sheet) => (sheet.parts[1].notes[0].lengthS = 3600))).not.toThrow();
    expect(atBounds((sheet) => (sheet.parts[1].notes[0].midi = 0))).not.toThrow();
    expect(atBounds((sheet) => (sheet.parts[1].notes[0].midi = 127))).not.toThrow();
    expect(atBounds((sheet) => (sheet.chords[0].notes = [0, 127]))).not.toThrow();
    expect(atBounds((sheet) => (sheet.chords[1].atS = 16))).not.toThrow();
    expect(
      atBounds(
        (sheet) =>
          (sheet.fullness = [
            [-8, 0],
            [16, 1],
          ]),
      ),
    ).not.toThrow();
  });

  it('refuses the two pitches without measure that broke the strands', () => {
    const wild = changed((sheet) => {
      sheet.parts[1].notes = [
        { atS: 1, lengthS: 1, midi: -1e308, strength: 1 },
        { atS: 2, lengthS: 1, midi: 1e308, strength: 1 },
      ];
    });
    expect(() => asSheet(wild)).toThrow(
      'Not a sheet: parts[1].notes[0].midi has to be from 0 to 127, and is -1e+308.',
    );
  });

  it('leaves out what a sheet does not have', () => {
    const sheet = asSheet(
      changed((sheet) => {
        sheet.madeBy = 'a script';
        sheet.parts[0].colour = 'red';
        sheet.parts[0].notes[0].finger = 2;
      }),
    );
    expect(sheet).toEqual(good());
  });

  it.each([
    [1.4, 1],
    [-0.2, 0],
    [0.35, 0.35],
  ])('brings a strength of %d to %d, and nothing else', (strength, kept) => {
    const sheet = asSheet(changed((sheet) => (sheet.parts[1].notes[0].strength = strength)));
    expect(sheet.parts[1]!.notes[0]).toEqual({ atS: 1, lengthS: 2, midi: 62.4, strength: kept });
  });

  it('takes a note outside the song and two points at one time', () => {
    const sheet = asSheet(
      changed((sheet) => {
        sheet.parts[0].notes[0].atS = -1;
        sheet.parts[1].notes[0].lengthS = 0;
        sheet.fullness = [
          [0, 0.2],
          [4, 0.2],
          [4, 1],
        ];
      }),
    );
    expect(sheet.parts[0]!.notes[0]!.atS).toBe(-1);
    expect(sheet.parts[1]!.notes[0]!.lengthS).toBe(0);
    expect(sheet.fullness).toHaveLength(3);
  });

  it.each<[string, unknown, string]>([
    ['no object', 'a song', 'Not a sheet: the sheet has to be an object, and is "a song".'],
    ['nothing', null, 'Not a sheet: the sheet has to be an object, and is null.'],
    ['a list', [good()], 'Not a sheet: the sheet has to be an object, and is a list.'],
  ])('refuses %s', (_, value, message) => {
    expect(() => asSheet(value)).toThrow(message);
  });

  it.each<[string, (sheet: any) => void, string]>([
    [
      'a missing title',
      (sheet) => delete sheet.title,
      'Not a sheet: title has to be a text, and is missing.',
    ],
    [
      'a title that is a number',
      (sheet) => (sheet.title = 7),
      'Not a sheet: title has to be a text, and is 7.',
    ],
    [
      'a tempo of 0',
      (sheet) => (sheet.bpm = 0),
      'Not a sheet: bpm has to be from 20 to 400, and is 0.',
    ],
    [
      'a tempo below any music',
      (sheet) => (sheet.bpm = 19.5),
      'Not a sheet: bpm has to be from 20 to 400, and is 19.5.',
    ],
    [
      'a tempo above any music',
      (sheet) => (sheet.bpm = 401),
      'Not a sheet: bpm has to be from 20 to 400, and is 401.',
    ],
    [
      'a tempo without measure',
      (sheet) => (sheet.bpm = 1e308),
      'Not a sheet: bpm has to be from 20 to 400, and is 1e+308.',
    ],
    [
      'a tempo as text',
      (sheet) => (sheet.bpm = '120'),
      'Not a sheet: bpm has to be a number, and is "120".',
    ],
    [
      'a bar of -4 beats',
      (sheet) => (sheet.beatsPerBar = -4),
      'Not a sheet: beatsPerBar has to be from 1 to 32, and is -4.',
    ],
    [
      'a bar without beats',
      (sheet) => (sheet.beatsPerBar = 0),
      'Not a sheet: beatsPerBar has to be from 1 to 32, and is 0.',
    ],
    [
      'a bar of half a beat',
      (sheet) => (sheet.beatsPerBar = 0.5),
      'Not a sheet: beatsPerBar has to be from 1 to 32, and is 0.5.',
    ],
    [
      'a bar of 33 beats',
      (sheet) => (sheet.beatsPerBar = 33),
      'Not a sheet: beatsPerBar has to be from 1 to 32, and is 33.',
    ],
    [
      'a first beat without measure',
      (sheet) => (sheet.firstBeatS = -1e308),
      'Not a sheet: firstBeatS has to be from -8 to 16, no further outside the song than it is long, and is -1e+308.',
    ],
    [
      'a first beat more than the length of the song before it',
      (sheet) => (sheet.firstBeatS = -8.5),
      'Not a sheet: firstBeatS has to be from -8 to 16, no further outside the song than it is long, and is -8.5.',
    ],
    [
      'a first beat more than the length of the song after it',
      (sheet) => (sheet.firstBeatS = 16.5),
      'Not a sheet: firstBeatS has to be from -8 to 16, no further outside the song than it is long, and is 16.5.',
    ],
    [
      'a note long before the song',
      (sheet) => (sheet.parts[0].notes[0].atS = -9),
      'Not a sheet: parts[0].notes[0].atS has to be from -8 to 16, no further outside the song than it is long, and is -9.',
    ],
    [
      'a note long after the song, as in milliseconds',
      (sheet) => (sheet.parts[1].notes[0].atS = 1000),
      'Not a sheet: parts[1].notes[0].atS has to be from -8 to 16, no further outside the song than it is long, and is 1000.',
    ],
    [
      'a note of more than an hour',
      (sheet) => (sheet.parts[1].notes[0].lengthS = 1e308),
      'Not a sheet: parts[1].notes[0].lengthS has to be 3600 or less, an hour, and is 1e+308.',
    ],
    [
      'a note below those of MIDI',
      (sheet) => (sheet.parts[1].notes[0].midi = -1),
      'Not a sheet: parts[1].notes[0].midi has to be from 0 to 127, and is -1.',
    ],
    [
      'a note above those of MIDI',
      (sheet) => (sheet.parts[1].notes[0].midi = 127.5),
      'Not a sheet: parts[1].notes[0].midi has to be from 0 to 127, and is 127.5.',
    ],
    [
      'a note as a frequency without measure',
      (sheet) => (sheet.parts[1].notes[0].midi = -1e308),
      'Not a sheet: parts[1].notes[0].midi has to be from 0 to 127, and is -1e+308.',
    ],
    [
      'a chord with a note above those of MIDI',
      (sheet) => (sheet.chords[0].notes = [48, 55, 128]),
      'Not a sheet: chords[0].notes[2] has to be from 0 to 127, and is 128.',
    ],
    [
      'a chord long after the song',
      (sheet) => (sheet.chords[1].atS = 17),
      'Not a sheet: chords[1].atS has to be from -8 to 16, no further outside the song than it is long, and is 17.',
    ],
    [
      'a point long before the song',
      (sheet) => (sheet.fullness[0] = [-1e308, 0.2]),
      'Not a sheet: fullness[0][0] has to be from -8 to 16, no further outside the song than it is long, and is -1e+308.',
    ],
    [
      'a point long after the song',
      (sheet) =>
        (sheet.tension = [
          [0, 0],
          [16.5, 1],
        ]),
      'Not a sheet: tension[1][0] has to be from -8 to 16, no further outside the song than it is long, and is 16.5.',
    ],
    [
      'a missing first beat',
      (sheet) => delete sheet.firstBeatS,
      'Not a sheet: firstBeatS has to be a number, and is missing.',
    ],
    [
      'a negative length',
      (sheet) => (sheet.lengthS = -8),
      'Not a sheet: lengthS has to be 0 or more, and is -8.',
    ],
    [
      'a length without end',
      (sheet) => (sheet.lengthS = Infinity),
      'Not a sheet: lengthS has to be a number, and is Infinity.',
    ],
    [
      'a length of more than an hour',
      (sheet) => (sheet.lengthS = 3600.5),
      'Not a sheet: lengthS has to be 3600 or less, an hour, and is 3600.5.',
    ],
    [
      'a length in milliseconds',
      (sheet) => (sheet.lengthS = 215000),
      'Not a sheet: lengthS has to be 3600 or less, an hour, and is 215000.',
    ],
    [
      'parts that are no list',
      (sheet) => (sheet.parts = {}),
      'Not a sheet: parts has to be a list, and is an object.',
    ],
    [
      'a part that is no object',
      (sheet) => (sheet.parts[1] = 'words'),
      'Not a sheet: parts[1] has to be an object, and is "words".',
    ],
    [
      'a part without a name',
      (sheet) => delete sheet.parts[1].name,
      'Not a sheet: parts[1].name has to be a text, and is missing.',
    ],
    [
      'a role that there is not',
      (sheet) => (sheet.parts[1].role = 'guitar'),
      'Not a sheet: parts[1].role has to be one of kick, bass, chords, tune, voice, drum, cymbal, and is "guitar".',
    ],
    [
      'a part without a role',
      (sheet) => delete sheet.parts[0].role,
      'Not a sheet: parts[0].role has to be one of kick, bass, chords, tune, voice, drum, cymbal, and is missing.',
    ],
    [
      'a part without notes',
      (sheet) => delete sheet.parts[0].notes,
      'Not a sheet: parts[0].notes has to be a list, and is missing.',
    ],
    [
      'a note with a negative length',
      (sheet) => (sheet.parts[1].notes[0].lengthS = -0.5),
      'Not a sheet: parts[1].notes[0].lengthS has to be 0 or more, and is -0.5.',
    ],
    [
      'a note at a time that is no number',
      (sheet) => (sheet.parts[1].notes[0].atS = NaN),
      'Not a sheet: parts[1].notes[0].atS has to be a number, and is NaN.',
    ],
    [
      'a note at no time',
      (sheet) => delete sheet.parts[0].notes[0].atS,
      'Not a sheet: parts[0].notes[0].atS has to be a number, and is missing.',
    ],
    [
      'a note that does not say whether it has a pitch',
      (sheet) => delete sheet.parts[0].notes[0].midi,
      'Not a sheet: parts[0].notes[0].midi has to be a number or null, and is missing.',
    ],
    [
      'a pitch by its name',
      (sheet) => (sheet.parts[1].notes[0].midi = 'D4'),
      'Not a sheet: parts[1].notes[0].midi has to be a number or null, and is "D4".',
    ],
    [
      'a note without a strength',
      (sheet) => delete sheet.parts[1].notes[0].strength,
      'Not a sheet: parts[1].notes[0].strength has to be a number, and is missing.',
    ],
    [
      'missing fullness',
      (sheet) => delete sheet.fullness,
      'Not a sheet: fullness has to be a list, and is missing.',
    ],
    [
      'a point that is no pair',
      (sheet) => (sheet.fullness[1] = [4, 1, 2]),
      'Not a sheet: fullness[1] has to be a pair of a time and a share, and is a list.',
    ],
    [
      'a point that is an object',
      (sheet) => (sheet.tension[0] = { atS: 0, share: 0 }),
      'Not a sheet: tension[0] has to be a pair of a time and a share, and is an object.',
    ],
    [
      'a share above 1',
      (sheet) => (sheet.fullness[1] = [4, 1.2]),
      'Not a sheet: fullness[1][1] has to be a share from 0 to 1, and is 1.2.',
    ],
    [
      'a share below 0',
      (sheet) => (sheet.tension[0] = [0, -0.1]),
      'Not a sheet: tension[0][1] has to be a share from 0 to 1, and is -0.1.',
    ],
    [
      'a point at no time',
      (sheet) => (sheet.fullness[0] = [null, 0.2]),
      'Not a sheet: fullness[0][0] has to be a number, and is null.',
    ],
    [
      'points out of order',
      (sheet) => (sheet.fullness = [...sheet.fullness, [2, 0.5]]),
      'Not a sheet: fullness[2] has to be at or after fullness[1] in time, and is 2.',
    ],
    [
      'missing chords',
      (sheet) => delete sheet.chords,
      'Not a sheet: chords has to be a list, and is missing.',
    ],
    [
      'a chord without notes',
      (sheet) => delete sheet.chords[1].notes,
      'Not a sheet: chords[1].notes has to be a list, and is missing.',
    ],
    [
      'a chord of names',
      (sheet) => (sheet.chords[0].notes = [48, 'G', 60]),
      'Not a sheet: chords[0].notes[1] has to be a number, and is "G".',
    ],
    [
      'a chord at no time',
      (sheet) => (sheet.chords[0].atS = true),
      'Not a sheet: chords[0].atS has to be a number, and is true.',
    ],
    [
      'chords out of order',
      (sheet) => (sheet.chords[1].atS = 0.25),
      'Not a sheet: chords[1] has to be at or after chords[0] in time, and is 0.25.',
    ],
  ])('refuses %s', (_, change, message) => {
    expect(() => asSheet(changed(change))).toThrow(new Error(message));
  });
});
