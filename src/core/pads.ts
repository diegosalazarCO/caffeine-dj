// What our own band has to play with in each genre: the pads of a launchpad, as data.
//
// A bar has 16 signs, one for each sixteenth in the tempo in which people know the genre. Several bars take turns. `.` is a
// rest and `-` holds the note before it. The other signs:
//
//   drums   `x` is a full stroke and `o` a soft one
//   chords  `x` strikes, `o` strikes at half the gain, and `>` strikes the chord of the next bar early
//   bass    `R` is the root of the chord, `5` its fifth, or the octave where the key has no such fifth, `8` the octave, and
//           `n` leads into the next chord
//   lead    `0` to `4` are the five notes of the key from the first one up, and `5` is the octave
//
// Rows: 1 is thin, 2 is the groove and 3 a twist of it. The owner has heard row 2 of the drums, the hats and the bass, and the
// fills, and approved them: they stay as they are. Two things have changed since, and nobody has heard them: the first bar of
// the hip hop bass rings on to its end, and fills play without their kick. Nobody has heard anything else here either.
import type { Bass, Drum, Instrument, Melodic } from './dsp/kit.ts';
import type { Genre } from './genre.ts';
import type { Mode, Progression } from './harmony.ts';

type Bar = string;
export type Bars = readonly Bar[];
export const STEPS_PER_BAR = 16;

/** Late second halves: 0.5 is straight and 0.67 a full shuffle. Of a beat, or of half a beat. */
export interface Swing {
  readonly of: number;
  readonly to: number;
}

/** What each drum plays. */
export type DrumPad = Partial<Readonly<Record<Drum, Bars>>>;
/** One bar that ends on the line behind it. */
export type Fill = Partial<Readonly<Record<Drum, Bar>>>;
type Three<T> = readonly [T, T, T];
/** Two bars of a tune. */
type Hook = readonly [Bar, Bar];

/** What the band can do in the last beats before a line. The kick is out, and what follows is the drop. */
export type Move = 'fill' | 'stop' | 'stutter' | 'break' | 'roll' | 'lift' | 'swell' | 'pulse';

export interface Pack {
  /** At half or double this tempo, everything is played at half or double speed. */
  readonly homeBpm: number;
  readonly swing?: Swing;
  readonly drums: Three<DrumPad>;
  /** What keeps the time. */
  readonly hats: Three<DrumPad>;
  readonly perc: Three<DrumPad>;
  readonly fill: Fill;
  /**
   * Another one, which leads from the live song into the first bar alone, so that the fill is kept for the turn. Written as a
   * drummer of the genre would play it, but nobody has heard any of them.
   */
  readonly pickup: Fill;
  readonly bass: { readonly on: Bass; readonly rows: Three<Bars> };
  readonly chords: Three<{ readonly on: Melodic; readonly bars: Bars }>;
  /** The lowest and the highest note of its chords, where that is not the usual `HAND`. */
  readonly hand?: readonly [number, number];
  readonly lead: {
    readonly on: Melodic;
    /** The lowest and the highest note that it plays, counted as in MIDI. */
    readonly range: readonly [number, number];
    readonly hooks: readonly [Hook, Hook];
  };
  readonly progressions: { readonly [M in Mode]: Three<Progression<M>> };
  /** How loud a downbeat crashes, against that of a rock band. */
  readonly crash: number;
  /** Goes on evenly while the tempo halves or doubles. */
  readonly pulse: Drum;
  /** Null where nobody plays one. */
  readonly roll: Drum | null;
  readonly stutter: Drum;
  /** How well each move suits the genre, before its turn to the next one and before the next song. */
  readonly turns: Partial<Readonly<Record<Move, number>>>;
  readonly landings: Partial<Readonly<Record<Move, number>>>;
}

export const PADS: Readonly<Record<Genre, Pack>> = {
  rock: {
    homeBpm: 125,
    drums: [
      { rockSnare: ['....x.......x...'] },
      {
        rockKick: ['x.......x.x.....', 'x.....x.x.x.....'],
        rockSnare: ['....x.......x...', '....x.......x..o'],
      },
      {
        rockKick: ['x.....x...x.....', 'x.....x...x...x.'],
        rockSnare: ['........x.......', '........x......o'],
      },
    ],
    hats: [
      { rockHat: ['x...x...x...x...'] },
      { rockHat: ['x.o.x.o.x.o.x.o.'] },
      { rockHat: ['x.x.x.x.x.x.x.x.'] },
    ],
    perc: [
      { tambourine: ['....x.......x...'] },
      { tambourine: ['..x...x...x...x.'] },
      { cowbell: ['x...o...x...o...'] },
    ],
    fill: {
      rockSnare: 'x.xxx.xx........',
      highTom: '........x.xx....',
      lowTom: '............x.xx',
      rockKick: 'x...x...x...x...',
    },
    // Time for two beats, then both hands together: and, four, and.
    pickup: {
      rockHat: 'x.o.x.o.x.......',
      rockSnare: '....x.....x.x.x.',
      lowTom: '..........x.x.x.',
    },
    bass: {
      on: 'picked',
      rows: [['R-----R-R-----R-'], ['R-R-R-R-R-R-R-R-', 'R-R-R-R-R-R-5-8-'], ['R-----R-R-5---n-']],
    },
    chords: [
      { on: 'chug', bars: ['x.o.o.x.o.o.x.o.'] },
      { on: 'strum', bars: ['x--x--x-----x-x-'] },
      { on: 'strum', bars: ['x-----------..>-'] },
    ],
    lead: {
      on: 'twang',
      range: [55, 78],
      hooks: [
        ['5--4--3-4-----..', '5--4--3-2-0-----'],
        ['3-.23---..1-2--.', '3-.23---..1-0---'],
      ],
    },
    progressions: {
      minor: [
        ['i', 'III', 'iv7s', 'VIIs'],
        ['i', 'VIIs', 'III', 'iv7s'],
        ['i', 'i', 'III', 'VIIs'],
      ],
      major: [
        ['I', 'V2', 'vi', 'ii7s'],
        ['I', 'I', 'V2', 'vi'],
        ['I', 'ii7s', 'vi', 'V2'],
      ],
    },
    ...{ crash: 1, pulse: 'cowbell', roll: 'rockSnare', stutter: 'rockSnare' },
    turns: { fill: 3, stop: 3, stutter: 1, break: 1 },
    landings: { fill: 3, roll: 1, lift: 1 },
  },
  jazz: {
    homeBpm: 130,
    swing: { of: 1, to: 0.65 },
    drums: [
      { brush: ['..o...o...o.x...', '..o.x.....o...o.'] },
      {
        softKick: ['x...o...x...o...', 'x...o...o.x.o...'],
        brush: ['..o...o...o.x...', '..o.x.....o...o.'],
      },
      { softKick: ['x.......x.......', 'x.......x.....o.'], brush: ['..o...o...o...o.'] },
    ],
    hats: [
      { ride: ['x...x...x...x...'], pedalHat: ['....x.......x...'] },
      { ride: ['x...x.o.x...x.o.'], pedalHat: ['....x.......x...'] },
      { ride: ['x.o.x.o.x.o.x.o.', 'x...x.o.x.o.x.o.'], pedalHat: ['....x.......x...'] },
    ],
    perc: [
      { rim: ['............x...'] },
      { shaker: ['....x.......x...'] },
      { shaker: ['o.x.o.x.o.x.o.x.'] },
    ],
    fill: {
      ride: 'x...x...........',
      brush: 'x.o.x.x...x.....',
      rim: '..........x.x.x.',
      softKick: 'x.....x.....x...',
    },
    // The brushes push into the line from the second half of three and of four.
    pickup: {
      ride: 'x...x...x.......',
      pedalHat: '....x.......x...',
      brush: '..o...o...x...x.',
    },
    bass: {
      on: 'upright',
      rows: [
        ['R-------5-----n-'],
        ['R---5---8---5---', '8---5---R---5-R-'],
        ['R---5---8---n---', '8---5---R---5-n-'],
      ],
    },
    chords: [
      { on: 'keys', bars: ['x.....x-........'] },
      { on: 'keys', bars: ['..x.....x---....', '......x-......>-'] },
      { on: 'keys', bars: ['x-----------....'] },
    ],
    // The horn plays where a right hand usually does. No recording is near the notes below these.
    hand: [50, 71],
    lead: {
      on: 'horn',
      range: [52, 76],
      hooks: [
        ['..3-4-5---....4-', '3-2-1-0-----....'],
        ['3-3-..4-3---....', '..........1-0--.'],
      ],
    },
    progressions: {
      minor: [
        ['i11', 'i11', 'iv7s', 'i11'],
        ['i11', 'III6', 'iv7s', 'v7s'],
        ['i7', 'iv7s', 'i11', 'v7s'],
      ],
      major: [
        ['I69', 'vi7', 'ii7s', 'V2'],
        ['I69', 'ii7s', 'I69', 'ii7s'],
        ['I69', 'I69', 'ii7s', 'V2'],
      ],
    },
    ...{ crash: 0.35, pulse: 'rim', roll: null, stutter: 'brush' },
    turns: { stop: 4, fill: 2, break: 1 },
    landings: { lift: 3, fill: 2 },
  },
  cumbia: {
    homeBpm: 100,
    drums: [
      { highConga: ['..x...x...x...x.'], cowbell: ['x...o...x...o...'] },
      {
        tambora: ['x.......x...x...'],
        highConga: ['..x...x...x...x.'],
        cowbell: ['x...o...x...o...'],
        lowConga: ['............x.xo', '......o...o.x.xx'],
      },
      {
        tambora: ['x.......x.....x.', 'x.......x...x.x.'],
        highConga: ['..x..ox...x..ox.'],
        cowbell: ['x...o...x...o...'],
      },
    ],
    hats: [
      { scrape: ['x...x...x...x...'] },
      { scrape: ['x...x...x...x...'], tick: ['..xo..xo..xo..xo'] },
      { scrape: ['x...x...x...x...'], tick: ['..xx..xo..xx..xo'] },
    ],
    perc: [
      { shaker: ['..x...x...x...x.'] },
      { shaker: ['x.oox.oox.oox.oo'] },
      { clave: ['x...x.x.x...x.x.'] },
    ],
    fill: {
      scrape: 'x...x...x.......',
      highConga: 'x.xx..x...xx..x.',
      lowConga: '....xx..xx..xx.x',
      tambora: 'x.......x.....x.',
    },
    // The high conga keeps calling between the beats while the scraper goes on, and the low one answers with a gallop into the
    // line.
    pickup: {
      scrape: 'x...x...x...x...',
      highConga: '..x...x...x.....',
      lowConga: '........x.oox.x.',
    },
    bass: {
      on: 'round',
      rows: [['R-----..5-----..'], ['R------.5---8---', 'R------.8---5---'], ['R-----..5---8-n-']],
    },
    chords: [
      { on: 'stab', bars: ['..x.......x.....'] },
      { on: 'stab', bars: ['..x...x...x...x.'] },
      { on: 'stab', bars: ['x-----..x-----..'] },
    ],
    lead: {
      on: 'reed',
      range: [65, 88],
      hooks: [
        ['..3-4-3-2-3-1---', '..2-3-2-1-2-0---'],
        ['5-4-3---..4-5---', '3-2-1---..2-0---'],
      ],
    },
    progressions: {
      minor: [
        ['i', 'III', 'VIIs', 'i'],
        ['i', 'VIIs', 'III', 'VIIs'],
        ['i', 'i', 'III', 'VIIs'],
      ],
      major: [
        ['I', 'V2', 'V2', 'I'],
        ['I', 'vi', 'ii7s', 'V2'],
        ['I', 'V2', 'vi', 'V2'],
      ],
    },
    ...{ crash: 0.6, pulse: 'clave', roll: 'highConga', stutter: 'highConga' },
    turns: { break: 4, fill: 3, stop: 1 },
    landings: { fill: 3, lift: 2 },
  },
  hipHop: {
    homeBpm: 90,
    swing: { of: 0.5, to: 0.6 },
    drums: [
      { rockSnare: ['....x.......x...'] },
      {
        deepKick: ['x......x..x.....', 'x.o....x..x..x..'],
        rockSnare: ['....x.......x...', '....x..o....x..o'],
      },
      { deepKick: ['x..x......x..x..'], rockSnare: ['....x.......x...'] },
    ],
    hats: [
      { hat: ['x...x...x...x...'] },
      { hat: ['x.o.x.o.x.o.x.oo', 'x.o.x.o.x.oox.o.'] },
      { hat: ['x.x.x.x.x.x.xxxx'] },
    ],
    perc: [
      { tambourine: ['....x.......x...'] },
      { shaker: ['o.x.o.x.o.x.o.x.'] },
      { highConga: ['x..x....o..x....'], lowConga: ['......x.......x.'] },
    ],
    fill: { hat: 'x.o.x.o.x.......', rockSnare: '....x..o.o..x.ox', deepKick: 'x......x..x.....' },
    // The backbeat on four is missing, and the hats run into the line.
    pickup: { hat: 'x.o.x.o.....ooxx', rockSnare: '....x...x..x....' },
    bass: {
      on: 'upright',
      rows: [['R------...R-----'], ['R----..R--5-----', 'R----..8--5-.R--'], ['R----..8--5-.n--']],
    },
    chords: [
      { on: 'keys', bars: ['x-----x-..x-----'] },
      { on: 'keys', bars: ['x---------x-..x-'] },
      { on: 'keys', bars: ['x---------------'] },
    ],
    lead: {
      on: 'bell',
      range: [70, 93],
      hooks: [
        ['3--4--....1---..', '2--1--....0-----'],
        ['0-....2-3-----..', '0-....2-1-..0---'],
      ],
    },
    progressions: {
      minor: [
        ['i7', 'i7', 'iv7s', 'iv7s'],
        ['i11', 'i11', 'III6', 'III6'],
        ['i7', 'i7', 'v7s', 'v7s'],
      ],
      major: [
        ['I69', 'I69', 'vi7', 'vi7'],
        ['ii7s', 'ii7s', 'I69', 'I69'],
        ['vi7', 'vi7', 'ii7s', 'ii7s'],
      ],
    },
    ...{ crash: 0.35, pulse: 'rim', roll: null, stutter: 'rockSnare' },
    turns: { stop: 3, stutter: 2, fill: 2 },
    landings: { lift: 3, fill: 2 },
  },
  house: {
    homeBpm: 124,
    swing: { of: 0.5, to: 0.54 },
    drums: [
      { clap: ['....x.......x...'] },
      { clubKick: ['x...x...x...x...'], clap: ['....x.......x...'] },
      {
        clubKick: ['x...x...x...x...', 'x...x...x...x.x.'],
        clap: ['....x.......x..o', '....x..o....x...'],
      },
    ],
    hats: [
      { openHat: ['..x...x...x...x.'] },
      { hat: ['o.oxo.oxo.oxo.ox'], openHat: ['..x...x...x...x.'] },
      { hat: ['oxoxoxoxoxoxoxox'], openHat: ['..x...x...x...x.'] },
    ],
    perc: [
      { tambourine: ['....x.......x...'] },
      { shaker: ['oxoxoxoxoxoxoxox'] },
      { highConga: ['..x.....x.x.....', '..x.....x.x..x..'], lowConga: ['......o.......x.'] },
    ],
    fill: { clap: 'o...x.o.x.x.xxxx', hat: 'o.oxo.oxo.oxo.ox', clubKick: 'x...x...x.......' },
    // The beat stops, and three claps are left.
    pickup: { clap: '....x...x..x..x.', hat: 'o.oxo.ox........', openHat: '..x...x.........' },
    bass: {
      on: 'synth',
      rows: [['..R-..R-..R-..R-'], ['..R-..R-..R-.8R-', '..R-..R-.85-..5-'], ['R-..8..R-..5..n-']],
    },
    chords: [
      { on: 'stab', bars: ['..x..x....x..x..'] },
      { on: 'stab', bars: ['x..x..x..x..x.x.'] },
      { on: 'stab', bars: ['x-----------....'] },
    ],
    lead: {
      on: 'stab',
      range: [67, 90],
      hooks: [
        ['0-.3-.4-.3-.5-4-', '0-.3-.4-.3-.1-3-'],
        ['..3...3...4...3.', '..1...1...2...0.'],
      ],
    },
    progressions: {
      minor: [
        ['i7', 'i7', 'v7s', 'v7s'],
        ['i7', 'III6', 'iv7s', 'v7s'],
        ['i11', 'i11', 'VIIs', 'iv7s'],
      ],
      major: [
        ['vi7', 'I69', 'ii7s', 'V2'],
        ['I69', 'I69', 'ii7s', 'ii7s'],
        ['vi7', 'vi7', 'I69', 'V2'],
      ],
    },
    ...{ crash: 1, pulse: 'clave', roll: 'clap', stutter: 'clap' },
    turns: { fill: 3, stutter: 2, break: 2, stop: 1 },
    landings: { roll: 4, lift: 2, fill: 2 },
  },
  urban: {
    homeBpm: 95,
    drums: [
      { rim: ['...x..x....x..x.'], tightSnare: ['...x..x....x..x.'] },
      {
        deepKick: ['x...x...x...x...'],
        rim: ['...x..x....x..x.'],
        tightSnare: ['...x..x....x..x.', '...x..x....x..xo'],
      },
      {
        deepKick: ['x.......x.......', 'x.......x...x...'],
        rim: ['...x..x....x..x.'],
        tightSnare: ['...x..x....x..x.', '...x..x....x..xo'],
      },
    ],
    hats: [
      { shaker: ['..x...x...x...x.'] },
      { shaker: ['o.x.o.x.o.x.o.x.'] },
      { shaker: ['ooxxooxxooxxooxx'] },
    ],
    perc: [
      { clave: ['x..x..x.x..x..x.'] },
      { highConga: ['..x..xo...x..xo.'], lowConga: ['.......x.......x'] },
      { tambourine: ['....x.......x...'] },
    ],
    fill: {
      shaker: 'o.x.o.x.o.x.....',
      tightSnare: '...x..x..x.xoxxx',
      deepKick: 'x...x...x.......',
    },
    // Half a bar of the beat, then the congas call, from high to low.
    pickup: {
      rim: '...x..x.........',
      tightSnare: '...x..x.........',
      highConga: '........x..x....',
      lowConga: '............x.x.',
    },
    bass: { on: 'sub', rows: [['R-------------..'], ['R--R--5-R--R--8-'], ['R-----R-R-----n-']] },
    chords: [
      { on: 'pluck', bars: ['..x...x...x...x.'] },
      { on: 'pluck', bars: ['x..x..x.x..x..x.'] },
      { on: 'pluck', bars: ['x-------x-------'] },
    ],
    lead: {
      on: 'mallet',
      range: [62, 85],
      hooks: [
        ['3--4--3-1--2--1-', '3--2--1-0-------'],
        ['..54--3-..32----', '..43--2-..10----'],
      ],
    },
    progressions: {
      minor: [
        ['i', 'III', 'VIIs', 'v7s'],
        ['i', 'VIIs', 'III', 'iv7s'],
        ['i', 'iv7s', 'VIIs', 'III'],
      ],
      major: [
        ['vi', 'I', 'V2', 'ii7s'],
        ['I', 'V2', 'vi', 'ii7s'],
        ['vi', 'ii7s', 'I', 'V2'],
      ],
    },
    ...{ crash: 0.7, pulse: 'clave', roll: 'tightSnare', stutter: 'tightSnare' },
    turns: { stutter: 3, fill: 3, break: 2, stop: 1 },
    landings: { fill: 3, roll: 2, lift: 1 },
  },
  drumAndBass: {
    homeBpm: 174,
    drums: [
      { snare: ['....x.......x...'] },
      {
        kick: ['x.........x.....', 'x.x.......x.....'],
        snare: ['....x..o.o..x..o', '....x..o.o..x.o.'],
      },
      { kick: ['x.........x.....'], snare: ['........x.......', '........x..o.o..'] },
    ],
    hats: [
      { hat: ['x...x...x...x...'] },
      { hat: ['x.o.x.o.x.o.x.o.'], openHat: ['................', '..............x.'] },
      { hat: ['x.x.x.x.x.x.x.x.'], openHat: ['..............x.'] },
    ],
    perc: [
      { shaker: ['o.x.o.x.o.x.o.x.'] },
      { shaker: ['x.oxx.oxx.oxx.ox'] },
      { highConga: ['..x..x....x..x.x'] },
    ],
    fill: { hat: 'x.o.x.o.x.o.x.o.', kick: 'x.........x.....', snare: '....x..o.oo.xoxx' },
    // The second backbeat comes half a beat late, as in the last bar of an old break.
    pickup: {
      hat: 'x.o.x.o.x.......',
      openHat: '..........x.....',
      snare: '.o..x..o.o....x.',
    },
    bass: {
      on: 'growl',
      rows: [['R-------------..'], ['R--------.R----.', 'R-----5--.8----.'], ['R-----8--.5----.']],
    },
    chords: [
      { on: 'keys', bars: ['x..x..x-........', '................'] },
      { on: 'keys', bars: ['x..x......x..x..'] },
      { on: 'keys', bars: ['x---------------'] },
    ],
    lead: {
      on: 'bell',
      range: [70, 93],
      hooks: [
        ['3-----4---5-----', '4-----3---------'],
        ['5-----4---3-----', '4-----2---3-----'],
      ],
    },
    progressions: {
      minor: [
        ['i7', 'i7', 'III6', 'III6'],
        ['i11', 'i11', 'iv7s', 'iv7s'],
        ['i7', 'i7', 'VIIs', 'v7s'],
      ],
      major: [
        ['I69', 'I69', 'vi7', 'vi7'],
        ['vi7', 'vi7', 'I69', 'I69'],
        ['I69', 'I69', 'ii7s', 'V2'],
      ],
    },
    ...{ crash: 1, pulse: 'rim', roll: 'snare', stutter: 'snare' },
    turns: { fill: 3, stutter: 2, stop: 2 },
    landings: { roll: 3, lift: 2, fill: 2 },
  },
};

/** Never over a song that still plays, and out before every drop. */
export const KICKS: ReadonlySet<Instrument> = new Set<Drum>([
  ...(['rockKick', 'softKick', 'tambora', 'clubKick', 'deepKick', 'kick'] as const),
]);

/** Everything that the band may play from a genre. The mixer gets it ready before a bridge. */
export function instrumentsOf(genre: Genre): readonly Instrument[] {
  const { drums, hats, perc, fill, pickup, bass, chords, lead, pulse, roll, stutter } = PADS[genre];
  const pads = [...drums, ...hats, ...perc, fill, pickup].flatMap(
    (pad) => Object.keys(pad) as Drum[],
  );
  const notes = [bass.on, ...chords.map(({ on }) => on), lead.on];
  const moves = [pulse, stutter, ...(roll ? [roll] : [])];
  return [...new Set<Instrument>([...pads, ...notes, ...moves, 'crash', 'swell'])];
}
