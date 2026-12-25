import { describe, expect, it } from 'vitest';
import type { Tonic } from '../key.ts';
import { GENRES } from '../genre.ts';
import { SOFT } from '../levels.ts';
import { PADS } from '../pads.ts';
import type { Choice } from '../routine.ts';
import { C_MAJOR, choiceOf, endOf } from './fake-ends.ts';
import { perform } from './perform.ts';
import { sharedStrokes } from './player.ts';

const C_MINOR: Tonic = { tonic: 0, isMajor: false };
const G_MAJOR: Tonic = { tonic: 7, isMajor: true };
const [ROCK, HOUSE] = [endOf('rock', 124), endOf('house', 124)];
const [TURN, UNDER] = [32, 48];

/** The notes that an instrument starts in a span, as MIDI numbers them. */
const notesOf = (
  drum: string,
  [live, next]: readonly [typeof ROCK, typeof ROCK],
  choice: Partial<Choice>,
  [from, to]: readonly [number, number] = [TURN, UNDER],
) =>
  perform(live, next, choiceOf(choice))
    .strokes.filter((stroke) => stroke.drum === drum && stroke.beat >= from && stroke.beat < to)
    .map(({ beat, note }) => [beat, note!.midi]);

describe('the bass', () => {
  const jazz = endOf('jazz', 130, { key: C_MINOR });
  // i, III, iv, v: C, E flat, F and G. A bar of the pattern each.
  const progression = { a: 1, b: 1 };
  const midi = (routine: Choice['routine']) =>
    notesOf('upright', [jazz, jazz], { routine, progression }, [40, UNDER]).map(([, note]) => note);

  it('plays an octave where the key has no fifth over the root', () => {
    // F has C. But over G there is a D, which is not one of the five of C minor.
    expect(midi('swap')).toEqual([29, 36, 41, 36, 43, 43, 31, 43, 31]);
  });

  it('steps to the next chord', () => {
    // From F to G over the note below that is in the key, which is F again. After the last bar there is no other chord.
    expect(midi('climb')).toEqual([29, 36, 41, 29, 43, 43, 31, 43, 29]);
  });

  it('steps from above if it can, and may go below its lowest string on the way', () => {
    const stepIn = (key: Tonic, progression: number) => {
      const choice = { routine: 'climb', progression: { a: 0, b: progression } } as const;
      return notesOf('picked', [ROCK, endOf('rock', 124, { key })], choice, [43.5, 44]);
    };
    // To D: E and C are both in C major.
    expect(stepIn(C_MAJOR, 0)).toEqual([[43.5, 40]]);
    // To the lowest E: F sharp is not one of the five of G major, and the D below is.
    expect(stepIn(G_MAJOR, 1)).toEqual([[43.5, 26]]);
  });

  it('has the first and the third chord where a part is only two bars long', () => {
    const slow = endOf('rock', 100);
    const roots = notesOf('picked', [slow, slow], {}, [8, 16]);
    // C and A minor, of C, G, A minor and D.
    expect([roots.at(0), roots.at(-1)]).toEqual([
      [8, 36],
      [13.5, 33],
    ]);
  });
});

describe('the chords', () => {
  it('of a guitar come early where the pattern says so, but never past the end of the part', () => {
    const minor = endOf('rock', 124, { key: C_MINOR });
    // Power chords on C, E flat, F and B flat.
    expect(notesOf('strum', [minor, minor], { routine: 'hush', turn: 'swell' })).toEqual([
      ...[
        [32, 48],
        [35.5, 51],
        [36, 51],
        [39.5, 41],
      ],
      ...[
        [40, 41],
        [43.5, 46],
        [44, 46],
      ],
    ]);
  });

  it('that come early at half speed are those that are due then, which may be the same ones', () => {
    // Two bars of the pattern fill one of the plan. C for a bar, then A minor.
    const slow = endOf('rock', 80);
    const notes = notesOf('strum', [ROCK, slow], { routine: 'climb', turn: 'roll' }, [32, 36]);
    expect(notes).toEqual([
      ...[
        [32, 48],
        [33.75, 48],
        [34, 48],
        [35.75, 45],
      ],
    ]);
  });

  it('lie lower where the tune is on a horn, which plays where a right hand usually does', () => {
    const jazz = endOf('jazz', 130);
    // The last chord of a guest from house, and the first one of the jazz pianist, who does not begin where the other one was.
    const chordAt = (drum: string, at: number) =>
      notesOf(drum, [HOUSE, jazz], {}, [at, at + 0.01]).map(([, note]) => note);
    expect(chordAt('stab', 36)).toEqual([60, 64, 67]);
    expect(chordAt('keys', 42)).toEqual([57, 60, 67]);
  });

  it('are the progression of rock wherever a guitar plays, and else that of whoever leads', () => {
    const firstRoot = (live: typeof ROCK) => notesOf('synth', [live, HOUSE], {})[0]![1];
    // The old chords stay for half of C. Rock begins on C, house on A.
    expect(firstRoot(ROCK)).toBe(36);
    expect(firstRoot(HOUSE)).toBe(33);
  });

  it('move as little as they can from one to the next', () => {
    const { strokes } = perform(HOUSE, HOUSE, choiceOf());
    const chordAt = (at: number) =>
      strokes.flatMap(({ drum, beat, note }) => (drum === 'stab' && beat === at ? note!.midi : []));
    expect([16.5, 20.5, 24, 28].map(chordAt)).toEqual([
      [64, 67, 72],
      [62, 64, 69],
      [60, 67, 69],
      [62, 67, 69],
    ]);
  });

  it('are as loud with three notes as a power chord with one, and softer where the pattern is', () => {
    const gainsOf = (live: typeof ROCK, drum: string) =>
      new Set(
        perform(live, live, choiceOf())
          .strokes.filter((stroke) => stroke.drum === drum && stroke.beat < 28)
          .map(({ gain }) => gain),
      );
    expect(gainsOf(HOUSE, 'stab')).toEqual(new Set([1 / Math.sqrt(3)]));
    expect(gainsOf(ROCK, 'chug')).toEqual(new Set([1, 0.5]));
  });

  it('make room for a tune that they would hide', () => {
    expect(sharedStrokes(['0-1-2...3.......'], ['x...x...........'])).toBe(0.5);
    expect(sharedStrokes(['0-1-2...3.......', '4...............'], ['..>.............'])).toBe(0.2);
    const rowBeside = (hook: number) => {
      const { lit } = perform(HOUSE, HOUSE, choiceOf({ hook: { a: 0, b: hook } }));
      return lit.find(({ column, from }) => column === 'chords' && from === 40)!.row;
    };
    // The first tune has all its notes on the strokes of row 2 and none on those of row 1. The second shares half with both,
    // and nothing with a held chord.
    expect(rowBeside(0)).toBe(1);
    expect(rowBeside(1)).toBe(3);
  });

  it('may always be held under a tune, whatever they share with it', () => {
    const cumbia = endOf('cumbia', 124);
    const { lit } = perform(ROCK, cumbia, choiceOf({ routine: 'climb', turn: 'roll' }));
    const under = lit.find(({ column, from }) => column === 'chords' && from === TURN);
    // Row 1 would share less.
    expect(under!.row).toBe(3);
  });
});

describe('the lead', () => {
  it('goes on with its tune in the second half, with the other player', () => {
    const [live, next] = [endOf('rock', 100), endOf('house', 100)];
    const { lit } = perform(live, next, choiceOf({ routine: 'talk' }));
    const players = lit.filter(({ column, to }) => column === 'lead' && to <= 16);
    expect(players.map(({ genre, from, to }) => [genre, from, to])).toEqual([
      ...[
        ['rock', 8, 12],
        ['house', 12, 14],
        ['house', 14, 16],
      ],
    ]);
  });

  it('goes on to the line through every move, also where it is all that is left', () => {
    for (const turn of ['fill', 'stop', 'break'] as const) {
      const tune = notesOf(PADS.house.lead.on, [ROCK, HOUSE], { routine: 'talk', turn }, [28, 32]);
      expect(tune.length, turn).toBeGreaterThan(0);
      expect(Math.max(...tune.map(([beat]) => beat!)), turn).toBeGreaterThanOrEqual(30);
    }
  });

  it('plays only the answer where there is room for one bar, because that is the bar that comes home', () => {
    const slow = endOf('cumbia', 100);
    // "4 3 2, 3 2 1 0" of C major, down to the first note of the key.
    const answer = notesOf('reed', [slow, slow], {}, [20, 24]);
    expect(answer.map(([, note]) => note)).toEqual([76, 79, 76, 74, 76, 72]);
    // With room for two there is the question first.
    const fast = endOf('cumbia', 124);
    const both = notesOf('reed', [ROCK, fast], {}, [40, 48]);
    expect(both).toHaveLength(12);
    expect(both.slice(6).map(([, note]) => note)).toEqual(answer.map(([, note]) => note));
  });

  it('holds its last note into the window, where that begins in the middle of it', () => {
    const jazz = endOf('jazz', 100);
    const { strokes } = perform(jazz, jazz, choiceOf({ routine: 'talk', hook: { a: 0, b: 0 } }));
    const home = strokes
      .filter(({ drum, beat }) => drum === PADS.jazz.lead.on && beat < 16)
      .at(-1)!;
    expect(home.beat).toBeLessThan(14);
    expect(home.note!.beats).toBeGreaterThan(1);
  });

  it('gives the answer to the player whose turn it is', () => {
    const [live, next] = [endOf('rock', 100), endOf('house', 100)];
    const { lit } = perform(live, next, choiceOf({ routine: 'talk' }));
    const players = lit.filter(({ column, from }) => column === 'lead' && from >= 16);
    expect(players.map(({ genre, from, to }) => [genre, from, to])).toEqual([
      ...[
        ['rock', 16, 20],
        ['house', 20, 24],
      ],
    ]);
    // The second bar of the tune of rock, in C major: C, A, G, E and C.
    const answer = notesOf('twang', [live, next], { routine: 'talk' }, [16, 20]);
    expect(answer.map(([, note]) => note)).toEqual([72, 69, 67, 64, 60]);
  });

  it('counts the window as room where it plays on through it', () => {
    // Half of B2 and its window are one bar together.
    const slow = endOf('rock', 100);
    const tune = notesOf('twang', [slow, slow], { routine: 'climb', turn: 'roll' }, [12, 16]);
    expect(tune.map(([beat]) => beat)).toEqual([12, 12.75, 13.5, 14, 14.5]);
    const loud = notesOf('twang', [ROCK, ROCK], { routine: 'climb', turn: 'roll' }, [24, 32]);
    // The question ends on its third stroke, held.
    expect(loud.map(([beat]) => beat)).toEqual([24, 24.75, 25.5, 26, 28, 28.75, 29.5, 30, 30.5]);
  });

  it('answers with the same tune in its own register', () => {
    const answer = notesOf('reed', [ROCK, endOf('cumbia', 124)], { routine: 'talk' }, [36, 40]);
    // The second bar of the tune of rock, in C major: C, A, G, E and C.
    expect(answer.map(([, note]) => note)).toEqual([84, 81, 79, 76, 72]);
  });
});

describe('the drums', () => {
  const backbeats = (genre: 'rock' | 'jazz', routine: Choice['routine']) => {
    const song = endOf(genre, 124);
    const { strokes } = perform(song, song, choiceOf({ routine, turn: 'swell' }));
    const drum = genre === 'rock' ? 'rockSnare' : 'brush';
    return strokes.filter((each) => each.drum === drum && each.beat >= 16 && each.beat < 20);
  };

  it('have a soft hand in a hush, and not only less gain', () => {
    expect(backbeats('rock', 'swap').map(({ gain, isSoft }) => [gain, isSoft])).toEqual([
      ...[1, 1].map((gain) => [gain, undefined]),
    ]);
    expect(backbeats('rock', 'hush').map(({ gain, isSoft }) => [gain, isSoft])).toEqual([
      ...[0.4, 0.4].map((gain) => [gain, true]),
    ]);
    // What was soft before is as much softer.
    const brushes = backbeats('jazz', 'hush').map(({ gain }) => Math.round(gain * 100) / 100);
    expect(brushes).toEqual([0.12, 0.12, 0.12, 0.4]);
  });

  it('keep the weight of their kick in a hush, and the hats that of theirs', () => {
    const { strokes } = perform(ROCK, ROCK, choiceOf({ routine: 'hush', turn: 'swell' }));
    const gainsOf = (name: string) =>
      new Set(strokes.flatMap(({ drum, gain }) => (drum === name ? gain : [])));
    expect(gainsOf('rockKick')).toEqual(new Set([1]));
    expect(gainsOf('rockHat')).toEqual(new Set([1, SOFT]));
  });
});

describe('a ride that swings', () => {
  const ridesIn = (from: number, to: number, facts: Partial<typeof ROCK> = {}) => {
    const jazz = endOf('jazz', 130, facts);
    const { strokes, lit } = perform(ROCK, jazz, choiceOf());
    const rides = strokes.filter(({ drum, beat }) => drum === 'ride' && beat >= from && beat < to);
    const row = lit.find((pad) => pad.column === 'hats' && pad.from >= from)!.row;
    return { row, offBeat: rides.filter(({ beat }) => Math.abs(beat - Math.round(beat)) > 0.01) };
  };

  it('plays only the beats along with a straight song, where it would lose its swing', () => {
    // Alone, at .65 of the beat.
    expect(ridesIn(40, 48).offBeat[0]!.beat % 1).toBeCloseTo(0.65, 9);
    expect(ridesIn(48, 64)).toEqual({ row: 1, offBeat: [] });
  });

  it('swings on with a song in triplets', () => {
    const { row, offBeat } = ridesIn(48, 60, { isTriplet: true });
    expect(row).toBe(2);
    expect(offBeat[0]!.beat % 1).toBeCloseTo(2 / 3, 9);
  });

  it('is not taken for hats whose sixteenths swing', () => {
    const hipHop = endOf('hipHop', 90);
    const { lit } = perform(hipHop, hipHop, choiceOf());
    expect(lit.find(({ column, from }) => column === 'hats' && from === 24)!.row).toBe(2);
  });
});

describe('the percussion', () => {
  const rowOf = (row: number, live = endOf('hipHop', 90)) => {
    const { lit } = perform(live, live, choiceOf({ perc: { a: row, b: row } }));
    return lit.find(({ column }) => column === 'perc')!.row;
  };

  it('plays the row that was drawn', () => {
    expect([0, 1, 2].map((row) => rowOf(row))).toEqual([1, 2, 3]);
  });

  it('moves on to another one where the hats or the drums have the same instrument', () => {
    // Urban keeps its time with a shaker, and so do rows 2 and 3 of the percussion of jazz.
    const { lit } = perform(
      endOf('urban', 95),
      endOf('jazz', 95),
      choiceOf({ routine: 'circle', perc: { a: 0, b: 1 } }),
    );
    const guests = lit.filter(
      ({ column, genre, to }) => column === 'perc' && genre === 'jazz' && to <= 16,
    );
    // Over the live song nobody plays hats in a circle, so there it may have a shaker. Row 2 would have only a stroke or two.
    expect(guests.map(({ from, row }) => [from, row])).toEqual([
      [4, 3],
      [6, 3],
      [14, 1],
    ]);
  });

  it('begins alone with four strokes a bar or more, or nobody would notice it', () => {
    for (const genre of GENRES)
      for (const row of [0, 1, 2])
        for (const routine of ['climb', 'talk', 'circle'] as const) {
          const [live, choice] = [endOf(genre, PADS[genre].homeBpm), { a: row, b: row }];
          const { strokes } = perform(live, live, choiceOf({ routine, perc: choice }));
          const bar = strokes.filter(({ beat }) => beat < 4);
          expect(bar.length, `${genre}, ${routine}, row ${row}`).toBeGreaterThanOrEqual(4);
        }
  });

  it('moves on to the very next row, if that is free', () => {
    // The fill of jazz has the rim of row 1.
    const { lit } = perform(endOf('jazz', 95), endOf('urban', 95), choiceOf());
    const rowAt = (at: number) =>
      lit.find(({ column, from }) => column === 'perc' && from === at)!.row;
    expect(rowAt(14)).toBe(2);
    // And its pickup over the live song has not.
    expect(rowAt(6)).toBe(1);
  });
});

it('marks each line with the cymbals of whoever leads into it or comes in on it', () => {
  const { strokes } = perform(ROCK, HOUSE, choiceOf({ turn: 'break' }));
  const cymbals = strokes.filter(({ drum }) => drum === 'crash' || drum === 'swell');
  expect(cymbals.map(({ drum, kit, beat }) => [drum, kit, beat])).toEqual([
    ['crash', 'rock', 16],
    ['crash', 'house', 32],
    ['crash', 'house', 64],
    ['swell', 'rock', 32],
    ['swell', 'house', 64],
  ]);
});

it('swells and crashes as loudly as the songs that meet there', () => {
  const gains = (a: number, b: number) => {
    const [live, next] = [
      { ...ROCK, lufs: a },
      { ...HOUSE, lufs: b },
    ];
    return perform(live, next, choiceOf({ turn: 'break' }))
      .strokes.filter(({ drum }) => drum === 'crash' || drum === 'swell')
      .map(({ gain }) => 20 * Math.log10(gain));
  };
  const usual = gains(-14, -14);
  // Where the band is alone it plays between the two songs, and later like the next one.
  const [alone, ...later] = gains(-14, -17).map((gain, i) => gain - usual[i]!);
  expect(alone).toBeCloseTo(-1.5, 9);
  for (const turned of later) expect(turned).toBeCloseTo(-3, 9);
});

it('keeps a swell under the drop that it leads to', () => {
  const swells = (choice: Partial<Choice>) =>
    perform(ROCK, ROCK, choiceOf(choice))
      .strokes.filter(({ drum }) => drum === 'swell')
      .map(({ gain }) => gain);
  expect(swells({ turn: 'break' })).toEqual([0.7, 0.7]);
  expect(swells({ routine: 'hush', turn: 'swell' })).toEqual([0.4, 0.4]);
});

it('hits the lines more gently in a hush', () => {
  const crashes = (routine: Choice['routine']) =>
    perform(ROCK, ROCK, choiceOf({ routine }))
      .strokes.filter(({ drum }) => drum === 'crash')
      .map(({ beat, gain }) => [beat, gain]);
  expect(crashes('swap')).toEqual([
    [16, 1],
    [32, 1],
    [64, 1],
  ]);
  expect(crashes('hush')).toEqual([
    [16, 0.4],
    [32, 0.4],
    [64, 0.4],
  ]);
});
