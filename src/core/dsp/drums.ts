// The drums of our own band, computed. Each number was chosen by measuring and by what the real thing is made of.
import { highPass, lowPass, noiseOf, sine, square, type Sides, type Voice } from './tones.ts';

interface Skin {
  readonly lengthS: number;
  /** Where the note settles, and how far above it the stroke begins. */
  readonly hz: number;
  readonly dropHz: number;
  /** How fast it settles, and how fast it fades. */
  readonly settle: number;
  readonly fall: number;
  /** The beater or the hand, which small speakers can play when they cannot play the note. */
  readonly click: number;
  readonly clickFall?: number;
  readonly drive?: number;
}

/** Anything with a skin: its note falls while it rings. */
function skin({
  lengthS,
  hz,
  dropHz,
  settle,
  fall,
  click,
  clickFall = 700,
  drive = 1.8,
}: Skin): Voice {
  return {
    lengthS,
    sides: () => {
      const noise = noiseOf(1);
      return (age) => {
        const turns = hz * age + (dropHz / settle) * (1 - Math.exp(-age * settle));
        const body = sine(turns) * Math.exp(-age * fall);
        return 0.9 * Math.tanh(drive * body + click * noise() * Math.exp(-age * clickFall));
      };
    },
  };
}

interface Snare {
  readonly lengthS: number;
  /** Two tones of the skin. */
  readonly tonesHz: readonly [number, number];
  readonly skinLevel: number;
  /** The wires under it: from where up they hiss, and how fast that fades. */
  readonly wiresHz: number;
  readonly wiresFall: number;
  readonly wires: number;
  /** A little of the room that it stands in. */
  readonly room: number;
}

function snare({ lengthS, tonesHz, skinLevel, wiresHz, wiresFall, wires, room }: Snare): Voice {
  return {
    lengthS,
    sides: (sampleRate, side) => {
      const filter = highPass(wiresHz, sampleRate);
      const noise = noiseOf(3 + side);
      return (age) => {
        const fall = (40 / 60) * (1 - Math.exp(-age * 60));
        const tones =
          sine(tonesHz[0] * age + fall) * Math.exp(-age * 24) +
          0.5 * sine(tonesHz[1] * age + fall) * Math.exp(-age * 34);
        const hiss =
          wires * Math.exp(-age * wiresFall) +
          1.1 * wires * Math.exp(-age * 110) +
          room * Math.exp(-age * 6);
        return 0.75 * Math.tanh(1.5 * (skinLevel * tones + filter(noise()) * hiss));
      };
    },
  };
}

interface Cymbal {
  readonly fromHz: number;
  /** How fast it fades. */
  readonly fall: number;
  readonly level: number;
  /** Share of the ringing plate, against plain hiss. */
  readonly metal: number;
  /** The tip of the stick on the plate. */
  readonly ping?: number;
}

/** Six square waves that fit no scale, as in the drum machines of the eighties, and noise. */
function cymbal({ fromHz, fall, level, metal, ping = 0 }: Cymbal): Sides {
  return (sampleRate, side) => {
    const [first, second] = [highPass(fromHz, sampleRate), highPass(fromHz, sampleRate)];
    const noise = noiseOf(7 + side);
    return (age) => {
      const plate = PLATE_HZ.reduce((sum, hz) => sum + square(2.4 * hz * age), 0) / PLATE_HZ.length;
      const both = metal * 2 * plate + (1 - metal) * noise();
      const tip = ping * (sine(3150 * age) + 0.6 * sine(4730 * age)) * Math.exp(-age * 22);
      return level * Math.exp(-age * fall) * second(first(both)) + tip;
    };
  };
}
const PLATE_HZ = [205.3, 304.4, 369.6, 522.7, 540, 800];

interface Hiss {
  readonly lengthS: number;
  readonly fromHz: number;
  readonly toHz: number;
  readonly level: number;
  /** How loud it is at each moment, from 0 to 1. */
  readonly shape: (age: number) => number;
  readonly peakS?: number;
}

/** Beads, brushes, hands and scrapers: noise with a shape. */
function hiss({ fromHz, toHz, level, shape, ...length }: Hiss): Voice {
  return {
    ...length,
    sides: (sampleRate, side) => {
      const [low, high] = [lowPass(toHz, sampleRate), highPass(fromHz, sampleRate)];
      const noise = noiseOf(11 + side);
      return (age) => level * shape(age) * low(high(noise()));
    },
  };
}

/** Comes in over `riseS` and fades. */
const swell = (riseS: number, fall: number) => (age: number) =>
  Math.min(1, age / riseS) * Math.exp(-Math.max(0, age - riseS) * fall);

/** A fork over the notches of a scraper, so many a second, for `lengthS`. */
const notches = (perS: number, lengthS: number) => (age: number) =>
  (0.25 + 0.75 * Math.exp(-6 * ((age * perS) % 1))) *
  swell(0.004, 60)(Math.max(0, age - lengthS + 0.004));

/** Several hands that do not clap at quite the same time. */
const hands = (age: number) =>
  [0, 0.011, 0.023].reduce(
    (loudest, atS) => Math.max(loudest, age < atS ? 0 : Math.exp(-(age - atS) * 160)),
    0.55 * Math.exp(-Math.max(0, age - 0.023) * 16) * (age < 0.023 ? 0 : 1),
  );

/** Beads on a frame, and the second time they land. */
const jingles = (age: number) => Math.exp(-age * 26) + 0.4 * Math.exp(-Math.abs(age - 0.02) * 120);

/** A cymbal that a soft roll brings up. */
const SWELL_PEAK_S = 2.49;

export const DRUM_VOICES = {
  // Drum and bass
  kick: skin({ lengthS: 0.32, hz: 50, dropHz: 180, settle: 42, fall: 11, click: 0.35 }),
  snare: snare({
    lengthS: 0.6,
    tonesHz: [190, 335],
    skinLevel: 0.75,
    ...{ wiresHz: 1500, wiresFall: 17, wires: 0.55, room: 0.07 },
  }),
  hat: { lengthS: 0.09, sides: cymbal({ fromHz: 7500, fall: 65, level: 2, metal: 0.5 }) },
  openHat: { lengthS: 0.4, sides: cymbal({ fromHz: 7000, fall: 11, level: 1.6, metal: 0.5 }) },
  crash: { lengthS: 2.2, sides: cymbal({ fromHz: 3500, fall: 2.4, level: 0.9, metal: 0.25 }) },

  // Rock: a big kit in a big room
  rockKick: skin({
    lengthS: 0.35,
    ...{ hz: 60, dropHz: 75, settle: 55, fall: 14 },
    ...{ click: 0.8, clickFall: 320, drive: 2.2 },
  }),
  rockSnare: snare({
    lengthS: 0.9,
    tonesHz: [178, 331],
    skinLevel: 0.95,
    ...{ wiresHz: 1100, wiresFall: 13, wires: 0.6, room: 0.16 },
  }),
  rockHat: { lengthS: 0.22, sides: cymbal({ fromHz: 5500, fall: 24, level: 1.5, metal: 0.35 }) },
  highTom: skin({ lengthS: 0.55, hz: 158, dropHz: 45, settle: 18, fall: 8, click: 0.25 }),
  lowTom: skin({ lengthS: 0.7, hz: 92, dropHz: 35, settle: 16, fall: 6.5, click: 0.25 }),

  // Jazz: a small kit, played softly
  softKick: skin({
    lengthS: 0.35,
    hz: 62,
    dropHz: 25,
    settle: 40,
    fall: 13,
    click: 0.06,
    drive: 1,
  }),
  ride: {
    lengthS: 1.3,
    sides: cymbal({ fromHz: 5000, fall: 4.2, level: 0.55, metal: 0.55, ping: 0.16 }),
  },
  pedalHat: { lengthS: 0.08, sides: cymbal({ fromHz: 6000, fall: 75, level: 1.7, metal: 0.4 }) },
  brush: hiss({ lengthS: 0.35, fromHz: 900, toHz: 7000, level: 1.1, shape: swell(0.012, 17) }),
  rim: snare({
    lengthS: 0.16,
    tonesHz: [540, 1680],
    skinLevel: 1.1,
    ...{ wiresHz: 3000, wiresFall: 90, wires: 0.2, room: 0.01 },
  }),

  // Urban: a drum machine from the Caribbean
  deepKick: skin({ lengthS: 0.5, hz: 47, dropHz: 140, settle: 36, fall: 7.5, click: 0.3 }),
  tightSnare: snare({
    lengthS: 0.3,
    tonesHz: [262, 498],
    skinLevel: 0.8,
    ...{ wiresHz: 2400, wiresFall: 30, wires: 0.6, room: 0.04 },
  }),
  shaker: hiss({ lengthS: 0.14, fromHz: 5200, toHz: 14000, level: 1.6, shape: swell(0.018, 42) }),

  // House
  clubKick: skin({ lengthS: 0.42, hz: 49, dropHz: 230, settle: 40, fall: 8, click: 0.3 }),
  clap: hiss({ lengthS: 0.4, fromHz: 900, toHz: 5200, level: 1.35, shape: hands }),

  // Cumbia: skins under the hands, and the scraper that never stops
  scrape: hiss({ lengthS: 0.13, fromHz: 2600, toHz: 9000, level: 2, shape: notches(95, 0.09) }),
  tick: hiss({ lengthS: 0.05, fromHz: 3200, toHz: 10000, level: 1.5, shape: swell(0.003, 90) }),
  highConga: skin({ lengthS: 0.3, hz: 318, dropHz: 45, settle: 60, fall: 17, click: 0.4 }),
  lowConga: skin({ lengthS: 0.4, hz: 208, dropHz: 35, settle: 45, fall: 12, click: 0.3 }),
  tambora: skin({ lengthS: 0.5, hz: 78, dropHz: 50, settle: 30, fall: 9, click: 0.2 }),
  cowbell: {
    lengthS: 0.28,
    sides: (sampleRate) => {
      const thin = highPass(500, sampleRate);
      return (age) =>
        0.34 * thin(square(562 * age) + square(845 * age)) * Math.exp(-age * 17) * 0.8;
    },
  },

  // Percussion of the pads that has no genre of its own
  clave: {
    lengthS: 0.12,
    sides: () => (age) => 0.6 * sine(2500 * age) * Math.exp(-age * 55),
  },
  tambourine: hiss({ lengthS: 0.22, fromHz: 6500, toHz: 14000, level: 1.2, shape: jingles }),
  swell: hiss({
    lengthS: 2.5,
    peakS: SWELL_PEAK_S,
    ...{ fromHz: 2500, toHz: 12000, level: 0.9 },
    shape: (age) => (age / SWELL_PEAK_S) ** 3,
  }),
} satisfies Record<string, Voice>;
