// What our own band plays: for each genre a few layers, like the pads of a launchpad, which the DJ starts one by one.
import type { Bass, Drum, Instrument } from './dsp/kit.ts';
import type { Genre } from './genre.ts';

/** One bar in sixteenths: `x` is a full stroke, `o` a soft one. */
type Bar = string;
export const STEPS_PER_BAR = 16;

export interface Layer {
  readonly drum: Drum;
  /** Bars that repeat. */
  readonly bars: readonly Bar[];
  /** Bar in which it joins in over a song that still plays. Kicks wait for the drop, because that song has its own. */
  readonly joins: 0 | 1 | 2 | 'drop';
}

/** The sixteenth it starts on, for how many, and semitones above the first note of the key. */
export type Note = readonly [step: number, steps: number, semitones: number];

/** Late second halves: 0.5 is straight and 0.67 a full shuffle. Of a beat, or of half a beat. */
export interface Swing {
  readonly of: number;
  readonly to: number;
}

export interface Groove {
  /** The tempo in which people know it. At half or double that, it is played at half or double speed. */
  readonly homeBpm: number;
  readonly swing?: Swing;
  /** In the order in which they join in. */
  readonly layers: readonly Layer[];
  /** Ends a section, in place of all layers. */
  readonly fill: Partial<Record<Drum, Bar>>;
  readonly bass: {
    readonly instrument: Bass;
    /** Bars that repeat. Only octaves and fifths, which fit a major key as well as a minor one. */
    readonly bars: readonly (readonly Note[])[];
  };
  /** Makes every groove as loud as a song. Measured, not guessed: see the `listen` skill. */
  readonly level: number;
  /** How loud its first downbeat crashes, against that of a rock band. */
  readonly crash: number;
}

const ROOT = 0;
const FIFTH = 7;
const OCTAVE = 12;

export const GROOVES: Readonly<Record<Genre, Groove>> = {
  /** Eighths on the hat, and a bass that follows them. */
  rock: {
    homeBpm: 125,
    layers: [
      { drum: 'rockHat', bars: ['x.o.x.o.x.o.x.o.'], joins: 0 },
      { drum: 'rockSnare', bars: ['....x.......x...', '....x.......x..o'], joins: 2 },
      { drum: 'rockKick', bars: ['x.......x.x.....', 'x.....x.x.x.....'], joins: 'drop' },
    ],
    fill: {
      rockSnare: 'x.xxx.xx........',
      highTom: '........x.xx....',
      lowTom: '............x.xx',
      rockKick: 'x...x...x...x...',
    },
    bass: {
      instrument: 'picked',
      bars: [
        [0, 2, 4, 6, 8, 10, 12, 14].map((step): Note => [step, 2, ROOT]),
        [
          ...[0, 2, 4, 6, 8, 10].map((step): Note => [step, 2, ROOT]),
          [12, 2, FIFTH],
          [14, 2, OCTAVE],
        ],
      ],
    },
    level: 0.86,
    crash: 1,
  },
  /** The ride leads, the kick is felt more than heard, and the bass walks. */
  jazz: {
    homeBpm: 130,
    swing: { of: 1, to: 0.65 },
    layers: [
      { drum: 'ride', bars: ['x...x.o.x...x.o.'], joins: 0 },
      { drum: 'pedalHat', bars: ['....x.......x...'], joins: 1 },
      { drum: 'brush', bars: ['..o...o...o.x...', '..o.x.....o...o.'], joins: 2 },
      { drum: 'softKick', bars: ['x...o...x...o...', 'x...o...o.x.o...'], joins: 'drop' },
    ],
    fill: {
      ride: 'x...x...........',
      brush: 'x.o.x.x...x.....',
      rim: '..........x.x.x.',
      softKick: 'x.....x.....x...',
    },
    bass: {
      instrument: 'upright',
      bars: [
        [
          [0, 4, ROOT],
          [4, 4, FIFTH],
          [8, 4, OCTAVE],
          [12, 4, FIFTH],
        ],
        [
          [0, 4, OCTAVE],
          [4, 4, FIFTH],
          [8, 4, ROOT],
          [12, 2, FIFTH],
          [14, 2, ROOT],
        ],
      ],
    },
    level: 1.3,
    crash: 0.35,
  },
  /** The dembow of reggaeton: four on the floor, and a snare in threes against it. */
  urban: {
    homeBpm: 95,
    layers: [
      { drum: 'shaker', bars: ['o.x.o.x.o.x.o.x.'], joins: 0 },
      { drum: 'rim', bars: ['...x..x....x..x.'], joins: 1 },
      { drum: 'tightSnare', bars: ['...x..x....x..x.', '...x..x....x..xo'], joins: 2 },
      { drum: 'deepKick', bars: ['x...x...x...x...'], joins: 'drop' },
    ],
    fill: {
      shaker: 'o.x.o.x.o.x.....',
      tightSnare: '...x..x..x.xoxxx',
      deepKick: 'x...x...x.......',
    },
    bass: {
      instrument: 'sub',
      bars: [
        [
          [0, 3, ROOT],
          [3, 3, ROOT],
          [6, 2, FIFTH],
          [8, 3, ROOT],
          [11, 3, ROOT],
          [14, 2, OCTAVE],
        ],
      ],
    },
    level: 1,
    crash: 0.7,
  },
  /** The scraper never rests, the small conga answers every beat, and the bass leaves the second beat out. */
  cumbia: {
    homeBpm: 100,
    layers: [
      { drum: 'scrape', bars: ['x...x...x...x...'], joins: 0 },
      { drum: 'tick', bars: ['..xo..xo..xo..xo'], joins: 0 },
      { drum: 'highConga', bars: ['..x...x...x...x.'], joins: 1 },
      { drum: 'cowbell', bars: ['x...o...x...o...'], joins: 2 },
      { drum: 'lowConga', bars: ['............x.xo', '......o...o.x.xx'], joins: 2 },
      { drum: 'tambora', bars: ['x.......x...x...'], joins: 'drop' },
    ],
    fill: {
      scrape: 'x...x...x.......',
      highConga: 'x.xx..x...xx..x.',
      lowConga: '....xx..xx..xx.x',
      tambora: 'x.......x.....x.',
    },
    bass: {
      instrument: 'round',
      bars: [
        [
          [0, 7, ROOT],
          [8, 4, FIFTH],
          [12, 4, OCTAVE],
        ],
        [
          [0, 7, ROOT],
          [8, 4, OCTAVE],
          [12, 4, FIFTH],
        ],
      ],
    },
    level: 1,
    crash: 0.6,
  },
  /** Four on the floor, and everything else between them. */
  house: {
    homeBpm: 124,
    swing: { of: 0.5, to: 0.54 },
    layers: [
      { drum: 'hat', bars: ['o.oxo.oxo.oxo.ox'], joins: 0 },
      { drum: 'openHat', bars: ['..x...x...x...x.'], joins: 1 },
      { drum: 'clap', bars: ['....x.......x...'], joins: 2 },
      { drum: 'clubKick', bars: ['x...x...x...x...'], joins: 'drop' },
    ],
    fill: { clap: 'o...x.o.x.x.xxxx', hat: 'o.oxo.oxo.oxo.ox', clubKick: 'x...x...x.......' },
    bass: {
      instrument: 'synth',
      bars: [
        [
          [2, 2, ROOT],
          [6, 2, ROOT],
          [10, 2, ROOT],
          [13, 1, OCTAVE],
          [14, 2, ROOT],
        ],
        [
          [2, 2, ROOT],
          [6, 2, ROOT],
          [9, 1, OCTAVE],
          [10, 2, FIFTH],
          [14, 2, FIFTH],
        ],
      ],
    },
    level: 1,
    crash: 1,
  },
  drumAndBass: {
    homeBpm: 174,
    layers: [
      { drum: 'hat', bars: ['x.o.x.o.x.o.x.o.'], joins: 0 },
      { drum: 'openHat', bars: ['................', '..............x.'], joins: 1 },
      { drum: 'snare', bars: ['....x..o.o..x..o', '....x..o.o..x.o.'], joins: 2 },
      { drum: 'kick', bars: ['x.........x.....', 'x.x.......x.....'], joins: 'drop' },
    ],
    fill: { hat: 'x.o.x.o.x.o.x.o.', kick: 'x.........x.....', snare: '....x..o.oo.xoxx' },
    bass: {
      instrument: 'growl',
      bars: [
        [
          [0, 9, ROOT],
          [10, 5, ROOT],
        ],
        [
          [0, 6, ROOT],
          [6, 3, FIFTH],
          [10, 5, OCTAVE],
        ],
      ],
    },
    level: 1,
    crash: 1,
  },
};

/** How loud each instrument is in its groove. */
export const LEVELS: Readonly<Record<Instrument, number>> = {
  ...{ kick: 0.6, snare: 0.62, hat: 0.75, openHat: 0.55, crash: 0.45, growl: 0.32 },
  ...{ rockKick: 0.62, rockSnare: 0.6, rockHat: 0.56, highTom: 0.42, lowTom: 0.45, picked: 0.4 },
  ...{ softKick: 0.5, ride: 0.95, pedalHat: 0.7, brush: 0.42, rim: 0.3, upright: 0.5 },
  ...{ deepKick: 0.56, tightSnare: 0.62, shaker: 0.34, sub: 0.27 },
  ...{ clubKick: 0.54, clap: 0.62, synth: 0.6 },
  ...{ scrape: 0.9, tick: 0.42, highConga: 0.32, lowConga: 0.38, tambora: 0.5, cowbell: 0.36 },
  round: 0.58,
};
export const SOFT = 0.3;
