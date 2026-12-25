import { describe, expect, it } from 'vitest';
import type { Instrument } from './dsp/kit.ts';
import { GENRES, type Genre } from './genre.ts';
import { CHORDS, FIVE, octaveFor, semitonesOf } from './harmony.ts';
import { pitchClass } from './lib/pitch.ts';
import { instrumentsOf, KICKS, PADS, type Bars, type Fill } from './pads.ts';

const packs = Object.entries(PADS);
const MODES = ['minor', 'major'] as const;
const KEYS = Array.from({ length: 24 }, (_, i) => ({ tonic: i % 12, isMajor: i >= 12 }));

it('writes every bar in 16 signs that its column knows', () => {
  const check = (bars: Bars, signs: RegExp) => {
    for (const bar of bars) {
      expect(bar).toMatch(signs);
      expect(bar).toHaveLength(16);
      // A note that is held has to begin in its own bar.
      expect(bar).toMatch(/^[^-]/);
      expect(bar).not.toContain('.-');
    }
  };
  for (const [, { drums, hats, perc, fill, pickup, bass, chords, lead }] of packs) {
    for (const pad of [...drums, ...hats, ...perc])
      for (const bars of Object.values(pad)) check(bars, /^[xo.]+$/);
    for (const bar of [fill, pickup]) check(Object.values(bar), /^[xo.]+$/);
    for (const bars of bass.rows) check(bars, /^[R58n.-]+$/);
    for (const { bars } of chords) check(bars, /^[xo>.-]+$/);
    for (const hook of lead.hooks) check(hook, /^[0-5.-]+$/);
  }
});

/** What the owner has heard and approved, note by note: the sixteenth, for how many, and semitones above the root. */
const APPROVED = {
  rock: {
    homeBpm: 125,
    layers: {
      rockHat: ['x.o.x.o.x.o.x.o.'],
      rockSnare: ['....x.......x...', '....x.......x..o'],
      rockKick: ['x.......x.x.....', 'x.....x.x.x.....'],
    },
    fill: {
      rockSnare: 'x.xxx.xx........',
      highTom: '........x.xx....',
      lowTom: '............x.xx',
      rockKick: 'x...x...x...x...',
    },
    bass: {
      on: 'picked',
      bars: [
        [
          [0, 2, 0],
          [2, 2, 0],
          [4, 2, 0],
          [6, 2, 0],
          [8, 2, 0],
          [10, 2, 0],
          [12, 2, 0],
          [14, 2, 0],
        ],
        [
          [0, 2, 0],
          [2, 2, 0],
          [4, 2, 0],
          [6, 2, 0],
          [8, 2, 0],
          [10, 2, 0],
          [12, 2, 7],
          [14, 2, 12],
        ],
      ],
    },
    crash: 1,
  },
  jazz: {
    homeBpm: 130,
    swing: { of: 1, to: 0.65 },
    layers: {
      ride: ['x...x.o.x...x.o.'],
      pedalHat: ['....x.......x...'],
      brush: ['..o...o...o.x...', '..o.x.....o...o.'],
      softKick: ['x...o...x...o...', 'x...o...o.x.o...'],
    },
    fill: {
      ride: 'x...x...........',
      brush: 'x.o.x.x...x.....',
      rim: '..........x.x.x.',
      softKick: 'x.....x.....x...',
    },
    bass: {
      on: 'upright',
      bars: [
        [
          [0, 4, 0],
          [4, 4, 7],
          [8, 4, 12],
          [12, 4, 7],
        ],
        [
          [0, 4, 12],
          [4, 4, 7],
          [8, 4, 0],
          [12, 2, 7],
          [14, 2, 0],
        ],
      ],
    },
    crash: 0.35,
  },
  urban: {
    homeBpm: 95,
    layers: {
      shaker: ['o.x.o.x.o.x.o.x.'],
      rim: ['...x..x....x..x.'],
      tightSnare: ['...x..x....x..x.', '...x..x....x..xo'],
      deepKick: ['x...x...x...x...'],
    },
    fill: {
      shaker: 'o.x.o.x.o.x.....',
      tightSnare: '...x..x..x.xoxxx',
      deepKick: 'x...x...x.......',
    },
    bass: {
      on: 'sub',
      bars: [
        [
          [0, 3, 0],
          [3, 3, 0],
          [6, 2, 7],
          [8, 3, 0],
          [11, 3, 0],
          [14, 2, 12],
        ],
      ],
    },
    crash: 0.7,
  },
  cumbia: {
    homeBpm: 100,
    layers: {
      scrape: ['x...x...x...x...'],
      tick: ['..xo..xo..xo..xo'],
      highConga: ['..x...x...x...x.'],
      cowbell: ['x...o...x...o...'],
      lowConga: ['............x.xo', '......o...o.x.xx'],
      tambora: ['x.......x...x...'],
    },
    fill: {
      scrape: 'x...x...x.......',
      highConga: 'x.xx..x...xx..x.',
      lowConga: '....xx..xx..xx.x',
      tambora: 'x.......x.....x.',
    },
    bass: {
      on: 'round',
      bars: [
        [
          [0, 7, 0],
          [8, 4, 7],
          [12, 4, 12],
        ],
        [
          [0, 7, 0],
          [8, 4, 12],
          [12, 4, 7],
        ],
      ],
    },
    crash: 0.6,
  },
  hipHop: {
    homeBpm: 90,
    swing: { of: 0.5, to: 0.6 },
    layers: {
      hat: ['x.o.x.o.x.o.x.oo', 'x.o.x.o.x.oox.o.'],
      rockSnare: ['....x.......x...', '....x..o....x..o'],
      deepKick: ['x......x..x.....', 'x.o....x..x..x..'],
    },
    fill: { hat: 'x.o.x.o.x.......', rockSnare: '....x..o.o..x.ox', deepKick: 'x......x..x.....' },
    bass: {
      on: 'upright',
      bars: [
        [
          [0, 5, 0],
          [7, 3, 0],
          // Was 4, so the owner has not heard this one. Alone, without a song or a chord, the band was silent for 0.2 s
          // behind it.
          [10, 6, 7],
        ],
        [
          [0, 5, 0],
          [7, 3, 12],
          [10, 2, 7],
          [13, 3, 0],
        ],
      ],
    },
    crash: 0.35,
  },
  house: {
    homeBpm: 124,
    swing: { of: 0.5, to: 0.54 },
    layers: {
      hat: ['o.oxo.oxo.oxo.ox'],
      openHat: ['..x...x...x...x.'],
      clap: ['....x.......x...'],
      clubKick: ['x...x...x...x...'],
    },
    fill: { clap: 'o...x.o.x.x.xxxx', hat: 'o.oxo.oxo.oxo.ox', clubKick: 'x...x...x.......' },
    bass: {
      on: 'synth',
      bars: [
        [
          [2, 2, 0],
          [6, 2, 0],
          [10, 2, 0],
          [13, 1, 12],
          [14, 2, 0],
        ],
        [
          [2, 2, 0],
          [6, 2, 0],
          [9, 1, 12],
          [10, 2, 7],
          [14, 2, 7],
        ],
      ],
    },
    crash: 1,
  },
  drumAndBass: {
    homeBpm: 174,
    layers: {
      hat: ['x.o.x.o.x.o.x.o.'],
      openHat: ['................', '..............x.'],
      snare: ['....x..o.o..x..o', '....x..o.o..x.o.'],
      kick: ['x.........x.....', 'x.x.......x.....'],
    },
    fill: { hat: 'x.o.x.o.x.o.x.o.', kick: 'x.........x.....', snare: '....x..o.oo.xoxx' },
    bass: {
      on: 'growl',
      bars: [
        [
          [0, 9, 0],
          [10, 5, 0],
        ],
        [
          [0, 6, 0],
          [6, 3, 7],
          [10, 5, 12],
        ],
      ],
    },
    crash: 1,
  },
};

it('keeps the grooves that the owner approved in the second rows and in the fills', () => {
  const SEMITONES: Readonly<Record<string, number>> = { R: 0, 5: 7, 8: 12 };
  const notesOf = (bar: string) =>
    [...bar.matchAll(/([R58])(-*)/g)].map(({ index, 1: sign, 2: held }) => [
      ...[index, 1 + held!.length, SEMITONES[sign!]],
    ]);
  for (const genre of GENRES) {
    const { homeBpm, swing, drums, hats, fill, bass, crash } = PADS[genre];
    expect({
      ...{ homeBpm, ...(swing && { swing }), layers: { ...hats[1], ...drums[1] }, fill, crash },
      bass: { on: bass.on, bars: bass.rows[1].map(notesOf) },
    }).toEqual(APPROVED[genre]);
  }
});

describe('the pickup into the first bar alone', () => {
  /** Everything that is struck from one sixteenth on, as drum and place. */
  const strokesOf = (bar: Fill, from = 0) =>
    Object.entries(bar).flatMap(([drum, signs]) =>
      [...signs].flatMap((sign, step) =>
        sign !== '.' && step >= from ? [[drum, step] as const] : [],
      ),
    );
  /** The second half, which is all that a short window hears. */
  const HALF = 8;

  it.each(packs)('of %s has only what its band plays anyway, and no kick', (_, pack) => {
    const { drums, hats, perc, fill, pickup } = pack;
    const others = new Set([...drums, ...hats, ...perc, fill].flatMap((pad) => Object.keys(pad)));
    for (const drum of Object.keys(pickup)) {
      expect(others).toContain(drum);
      expect(KICKS).not.toContain(drum);
    }
  });

  it.each(packs)('of %s takes two hands', (_, { pickup }) => {
    // A foot closes the hats, and whoever scrapes does nothing else.
    const hands = strokesOf(pickup).filter(([drum]) => drum !== 'pedalHat' && drum !== 'scrape');
    for (let at = 0; at < 16; at++)
      expect(hands.filter(([, step]) => step === at).length).toBeLessThanOrEqual(2);
  });

  it.each(packs)('of %s leads on to the line, and leaves room', (_, { pickup }) => {
    const struck = new Set(strokesOf(pickup, HALF).map(([, step]) => step));
    // The last stroke is half a beat before the line at the earliest.
    expect(Math.max(...struck)).toBeGreaterThanOrEqual(14);
    expect(struck.size).toBeLessThanOrEqual(6);
  });

  it.each(packs)('of %s is not taken for its fill', (_, { pickup, fill }) => {
    const [one, other] = [pickup, fill].map((bar) =>
      strokesOf(bar, HALF)
        .filter(([drum]) => !KICKS.has(drum as Instrument))
        .map(String),
    );
    const shared = one!.filter((stroke) => other!.includes(stroke)).length;
    expect(shared / (one!.length + other!.length - shared)).toBeLessThan(1 / 3);
  });
});

it('stays inside the five notes of a key, and gives guitars a fifth over every root', () => {
  for (const mode of MODES) {
    const five = FIVE[mode];
    for (const { root, tones } of Object.values(CHORDS[mode]))
      for (const tone of [root, ...tones]) expect(five).toContain(tone);
    const chords: Readonly<Record<string, { readonly root: number }>> = CHORDS[mode];
    for (const name of PADS.rock.progressions[mode].flat())
      expect(five).toContain(pitchClass(chords[name]!.root + 7));
  }
});

it('lets every lead instrument play every tune in every key', () => {
  const tunes = packs.flatMap(([, { lead }]) => lead.hooks);
  for (const [, { lead }] of packs)
    for (const key of KEYS)
      for (const tune of tunes) {
        const heights = [...tune.join('')].filter((sign) => /\d/.test(sign));
        const semitones = heights.map((sign) => semitonesOf(Number(sign), key));
        const first = octaveFor(semitones, key, lead.range);
        expect(pitchClass(first)).toBe(key.tonic);
        expect(first + Math.min(...semitones)).toBeGreaterThanOrEqual(lead.range[0]);
        expect(first + Math.max(...semitones)).toBeLessThanOrEqual(lead.range[1]);
      }
});

/** Semitones from note to note at the start of tunes that everybody knows, without repeated notes. */
const FAMOUS = {
  'Smoke on the Water': [3, 2, -5],
  'Seven Nation Army': [3, -3, -2, -2],
  'Sunshine of Your Love': [-2, 2, -5],
  'Whole Lotta Love': [3, -3, 3, 2],
  'Iron Man': [3, 2, 2],
  Satisfaction: [2, 1, -1],
  'Another One Bites the Dust': [3, -3, 5],
  'Billie Jean': [-5, 3, 2, -2, -3],
  'Shape of You': [3, -3, 3, -3],
};

it('has no tune that opens like a famous one', () => {
  for (const [genre, { lead }] of packs)
    for (const hook of lead.hooks)
      for (const isMajor of [false, true]) {
        const notes = [...hook.join('')].filter((sign) => /\d/.test(sign)).map(Number);
        const heights = notes.map((degree) => semitonesOf(degree, { tonic: 0, isMajor }));
        const steps = heights.slice(1).map((height, i) => height - heights[i]!);
        const moves = steps.filter((step) => step !== 0);
        for (const [name, opening] of Object.entries(FAMOUS))
          expect(moves.slice(0, opening.length), `${genre}: ${name}`).not.toEqual(opening);
      }
});

it('names every instrument that a genre can ask for, once', () => {
  const jazz: readonly Instrument[] = [
    ...(['brush', 'softKick', 'ride', 'pedalHat', 'rim', 'shaker'] as const),
    ...(['upright', 'keys', 'horn', 'crash', 'swell'] as const),
  ];
  expect(instrumentsOf('jazz').toSorted()).toEqual(jazz.toSorted());
  // Only in its stutter, its roll or its pulse.
  const moves: Partial<Record<Genre, Instrument>> = {
    hipHop: 'rim',
    drumAndBass: 'rim',
    house: 'clave',
  };
  for (const genre of GENRES) {
    const names = instrumentsOf(genre);
    expect(new Set(names).size).toBe(names.length);
    if (moves[genre]) expect(names).toContain(moves[genre]);
  }
});
