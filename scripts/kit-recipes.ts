// What the recordings of our own band are made of: which files stand for which instrument, and what is done to them.
// `build-kits.ts` turns this into `public/kits/` and `src/core/kit-files.ts`.
import type { Filter } from '../src/core/dsp/biquad.ts';
import type { Instrument } from '../src/core/dsp/kit.ts';
import type { Genre } from '../src/core/genre.ts';
import type { License } from './licenses.ts';

export interface Library {
  readonly title: string;
  readonly by: string;
  /** On GitHub. */
  readonly repository: string;
  readonly branch: string;
  readonly license: License;
}

/**
 * Public domain, every one. The name of each is that of its folder with the originals. Each repository has the text of CC0 1.0
 * as its LICENSE, git blob 0e259d42c996742e9e3cba14c677129b2c1b6311, checked on 2026-12-24. The notes beside
 * the TX81Z of VCSL say that its patches were made by users and sampled from the hardware.
 */
export const LIBRARIES = {
  'karoryfer.big-rusty-drums': {
    ...{ title: 'Big Rusty Drums', by: 'Karoryfer Samples' },
    ...{ repository: 'sfzinstruments/karoryfer.big-rusty-drums', branch: 'main' },
    license: 'CC0-1.0',
  },
  'karoryfer.meatbass': {
    ...{ title: 'Meatbass', by: 'Karoryfer Samples' },
    ...{ repository: 'sfzinstruments/karoryfer.meatbass', branch: 'master' },
    license: 'CC0-1.0',
  },
  'karoryfer.pastabass': {
    ...{ title: 'Pastabass', by: 'Karoryfer Samples' },
    ...{ repository: 'sfzinstruments/karoryfer.pastabass', branch: 'master' },
    license: 'CC0-1.0',
  },
  VCSL: {
    ...{ title: 'Versilian Community Sample Library', by: 'Versilian Studios and contributors' },
    ...{ repository: 'sgossner/VCSL', branch: 'master' },
    license: 'CC0-1.0',
  },
} as const satisfies Record<string, Library>;

/** Some of the takes of one stroke. */
export interface Recordings {
  /** With the library in front. `MIC` stands for each of `mics`. */
  readonly folder: string;
  readonly files: RegExp;
  /** How loud each microphone is in the mix. Without it there is one recording and no choice. */
  readonly mics?: Readonly<Record<string, number>>;
  /** How many of them the kit holds, spread over the strengths. More than there are repeats some at other speeds. */
  readonly takes: number;
}

/** What every sound can be given, in this order. */
export interface Treatment {
  /** Kept after its attack. */
  readonly lengthS: number;
  readonly isStereo?: true;
  /** -1 left to 1 right. Only for mono. */
  readonly pan?: number;
  readonly filters?: readonly Filter[];
  /** How hard it is driven into a tape that bends the peaks. */
  readonly drive?: number;
  /** After the drive, such as the loudspeaker of a guitar amplifier. */
  readonly after?: readonly Filter[];
  /** How much faster it plays. Changes its pitch. */
  readonly rate?: number;
  /** The takes differ by up to this share in speed, where there are few recordings. */
  readonly vary?: number;
  /** How much of the room it gets, against the others of its kit. */
  readonly room?: number;
}

export interface Stroke extends Treatment {
  readonly kind: 'stroke';
  readonly full: Recordings;
  readonly soft?: Recordings;
  /** For the same recordings played down: how loud a soft one is against a full one. */
  readonly softShare?: number;
}

/** Whatever plays notes. */
interface Pitched extends Treatment {
  /** MIDI number and recording, with the library in front. The build measures the pitch and stops if it is another one. */
  readonly notes: readonly (readonly [midi: number, file: string])[];
  /**
   * For so long it is as loud as its computed voice: about as long as its notes last. Only where a quarter second would put them
   * 1.5 dB off or more.
   */
  readonly heardS?: number;
}

/** One string, bar, reed or key, at the pitches that a kit holds. */
export interface Note extends Pitched {
  readonly kind: 'note';
  /** A blown note is on the beat when it speaks, a string when it is plucked. */
  readonly isBlown?: true;
}

/** A power chord: root, fifth and octave of one guitar, mixed before the drive because distortion hears them together. */
export interface PowerChord extends Pitched {
  readonly kind: 'chord';
  readonly roots: readonly number[];
  /** Takes of each root. */
  readonly takes: number;
  /** From one string to the next. */
  readonly strumS: number;
}

/** Grows up to its loudest moment, and is cut there. */
export interface Swell extends Treatment {
  readonly kind: 'swell';
  readonly file: string;
}

export type Recipe = Stroke | Note | PowerChord | Swell;

export interface KitRecipe {
  /** Seconds in which the room dies away, and how much of it is heard. It is in the files, because a phone has no power to spare. */
  readonly room: readonly [seconds: number, amount: number];
  readonly sounds: Partial<Readonly<Record<Instrument, Recipe>>>;
}

const highPass = (hz: number): Filter => ({ kind: 'highPass', hz, q: Math.SQRT1_2 });
const lowPass = (hz: number): Filter => ({ kind: 'lowPass', hz, q: Math.SQRT1_2 });
const lift = (hz: number, gainDb: number, q = 1): Filter => ({ kind: 'bell', hz, q, gainDb });

// ---- Big Rusty Drums: one real drum kit, with sticks and brushes, heard by several microphones.

/** Strokes of these strengths. The library numbers them from the softest up. */
const rusty = (
  folder: string,
  mics: Readonly<Record<string, number>>,
  strengths: readonly number[],
  takes: number,
): Recordings => ({
  folder: `karoryfer.big-rusty-drums/Samples/${folder}/MIC`,
  files: new RegExp(`_vl(${strengths.join('|')})_rr\\d+\\.flac$`),
  ...{ mics, takes },
});

const KICK = { kick: 1, oh: 0.7 };
const SNARE = { top: 1, btm: 0.35, oh: 1 };
const CYMBAL = { oh: 1, cl: 0.5 };
const TOM = { cl: 1, oh: 0.6 };

const crash: Stroke = {
  ...{ kind: 'stroke', lengthS: 2, isStereo: true, drive: 2 },
  full: rusty('crash_17/cr', { oh: 1, cl: 0.4 }, [4, 5], 2),
};
const sideStick = (takes: number): Stroke => ({
  ...{ kind: 'stroke', lengthS: 0.35, drive: 2 },
  full: rusty('snare_14/sidestick', { oh: 0.8, top: 1, btm: 0.2 }, [3, 4], takes),
});

// ---- VCSL: everything else that a school of music has in its cupboards.

const DRUMS = 'VCSL/Membranophones/Struck Membranophones';
const STRUCK = 'VCSL/Idiophones/Struck Idiophones';

const conga = (which: 'Quinto' | 'Conga', rate: number, pan: number, lengthS: number): Stroke => {
  const strokes = (strength: number, takes: number): Recordings => ({
    ...{ folder: `${DRUMS}/Conga`, files: new RegExp(`^${which}_HitN_v${strength}_`), takes },
  });
  return {
    ...{ kind: 'stroke', lengthS, rate, pan, vary: 0.012 },
    ...{
      full: strokes(3, 3),
      soft: strokes(2, 2),
      filters: [highPass(which === 'Quinto' ? 90 : 70)],
    },
  };
};
const congas = {
  highConga: conga('Quinto', 1.4, 0.25, 0.4),
  lowConga: conga('Conga', 1.15, 0.05, 0.45),
};

const shaker = (takes: number): Stroke => {
  const strokes = (way: 'Up' | 'Down'): Recordings => ({
    folder: `${STRUCK}/Shaker, Small`,
    files: new RegExp(`(High|Low)Faster_${way}`),
    takes,
  });
  return {
    ...{ kind: 'stroke', lengthS: 0.16, pan: -0.25, drive: 2, vary: 0.01 },
    ...{ full: strokes('Up'), soft: strokes('Down'), softShare: 0.45, filters: [highPass(2000)] },
  };
};
const tambourine: Stroke = {
  ...{ kind: 'stroke', lengthS: 0.3, pan: 0.3, vary: 0.012, filters: [highPass(1500)] },
  // There are only two recordings, one of them struck softly.
  full: { folder: `${STRUCK}/Tambourine 2`, files: /^Tamb2_Hit_v2/, takes: 3 },
  soft: { folder: `${STRUCK}/Tambourine 2`, files: /^Tamb2_Hit_v1/, takes: 2 },
};
const clave: Stroke = {
  ...{ kind: 'stroke', lengthS: 0.25, pan: -0.3, filters: [highPass(400)] },
  full: { folder: `${STRUCK}/Claves`, files: /^Claves1_Hit_v3_/, takes: 3 },
  vary: 0.01,
};
const cowbell = (full: number, soft?: number): Stroke => {
  const strokes = (files: RegExp, takes: number): Recordings => ({
    ...{ folder: `${STRUCK}/Cowbells`, files, takes },
  });
  return {
    ...{ kind: 'stroke', lengthS: 0.4, pan: 0.35, vary: 0.006, filters: [highPass(250)] },
    full: strokes(/^Cowbell1_(Normal_v3|Hit_v4)/, full),
    ...(soft && { soft: strokes(/^Cowbell1_(Normal_v2|Hit_v3)/, soft) }),
  };
};
const swell: Swell = {
  ...{ kind: 'swell', lengthS: 2.6, isStereo: true, filters: [highPass(300)] },
  file: `${STRUCK}/Suspended Cymbal 2/susCymb2_cresc_2.5s2.wav`,
};

/** The names in a file say the note, and every library counts its octaves in another way. */
const noted = (names: Readonly<Record<string, number>>, fileOf: (name: string) => string) =>
  Object.entries(names).map(([name, midi]) => [midi, fileOf(name)] as const);

const TX81Z = 'VCSL/Electrophones/TX81Z';
const electricPiano = (names: Readonly<Record<string, number>>) =>
  noted(names, (name) => `${TX81Z}/FM Piano/FMPiano_${name}_vl2.wav`);
const digitalPiano = (names: Readonly<Record<string, number>>) =>
  noted(names, (name) => `${TX81Z}/Piano 1/Piano 1_${name}_vl3.wav`);

const PASTA = 'karoryfer.pastabass/samples';
const MEAT = 'karoryfer.meatbass/Samples/pizz';

// ---- The kits

const rock: KitRecipe = {
  room: [0.55, 0.2],
  sounds: {
    ...{ crash, swell, tambourine, cowbell: cowbell(4) },
    rockKick: {
      ...{ kind: 'stroke', lengthS: 0.5, drive: 2, filters: [lift(70, 3), lift(3500, 4, 0.8)] },
      full: rusty('kick_24/kick', KICK, [12, 13, 14], 6),
    },
    rockSnare: {
      ...{ kind: 'stroke', lengthS: 0.6, isStereo: true, drive: 1.8, room: 1.6 },
      filters: [lift(190, 2)],
      full: rusty('snare_14/rimshot', { ...SNARE, oh: 1.1 }, [4, 5, 6], 4),
      soft: rusty('snare_14/center', SNARE, [2, 3, 4], 2),
    },
    rockHat: {
      ...{ kind: 'stroke', lengthS: 0.35, drive: 2.4, room: 0.4, filters: [highPass(250)] },
      full: rusty('hihat_14/lc', CYMBAL, [4, 5, 6], 4),
      soft: rusty('hihat_14/lc', CYMBAL, [1, 2], 3),
    },
    highTom: {
      ...{ kind: 'stroke', lengthS: 0.9, drive: 1.2, room: 1.3 },
      full: rusty('tom_14/center', TOM, [5, 6], 3),
    },
    lowTom: {
      ...{ kind: 'stroke', lengthS: 1, drive: 1.2, room: 1.3 },
      full: rusty('tom_18/center', TOM, [6, 7, 8], 3),
    },
    picked: {
      ...{ kind: 'note', lengthS: 1.4, drive: 2.2, room: 0 },
      filters: [highPass(32), lowPass(4200), lift(80, 2)],
      notes: [
        ...noted({ e2_vl3_rr1: 28, e2_vl3_rr2: 28, bb2_vl3_rr1: 34, bb2_vl3_rr2: 34 }, spaghetti),
        ...noted({ e3_vl3_rr1: 40, bb3_vl3_rr1: 46 }, spaghetti),
      ],
    },
    chug: {
      ...{ kind: 'chord', heardS: 0.12, lengthS: 0.5, pan: -0.2, drive: 3, strumS: 0 },
      roots: [40, 43, 46, 49],
      ...{ takes: 2, filters: [highPass(80)], after: [lowPass(5000)], room: 0.5 },
      notes: ['rr1', 'rr2'].flatMap((take) =>
        noted(
          { e3: 40, g3: 43, bb3: 46, db4: 49, e4: 52, bb4: 58, db5: 61 },
          (name) => `${PASTA}/tagliatelle/${name}_vl3_${take}.wav`,
        ),
      ),
    },
    strum: {
      ...{ kind: 'chord', lengthS: 2.4, pan: 0.2, drive: 2.5, strumS: 0.015 },
      ...{ roots: [40, 43, 46, 49], takes: 1, filters: [highPass(80)] },
      ...{ after: [lowPass(5000)], room: 0.5 },
      notes: noted(
        {
          e3_vl3_rr1: 40,
          g3_vl3_rr1: 43,
          bb3_vl3_rr1: 46,
          db4_vl3_rr1: 49,
          e4_vl3_rr1: 52,
          g4_vl3_rr1: 55,
          bb4_vl3_rr1: 58,
          db5_vl3_rr1: 61,
        },
        spaghetti,
      ),
    },
    twang: {
      ...{ kind: 'note', lengthS: 1.2, pan: 0.1, drive: 2 },
      ...{ filters: [highPass(150)], after: [lowPass(6000)] },
      notes: noted(
        {
          g4_vl3_rr1: 55,
          bb4_vl3_rr1: 58,
          db5_vl3_rr1: 61,
          e5_vl3_rr1: 64,
          g5_vl3_rr1: 67,
          bb5_vl3_rr1: 70,
          db6_vl3_rr1: 73,
        },
        spaghetti,
      ),
    },
  },
};

const jazz: KitRecipe = {
  room: [0.45, 0.13],
  sounds: {
    ...{ crash, swell, rim: sideStick(4), shaker: shaker(3) },
    softKick: {
      ...{ kind: 'stroke', lengthS: 0.45, drive: 1.6, rate: 1.12 },
      full: rusty('kick_24/kick', { kick: 0.7, oh: 1.4 }, [4, 5, 6], 4),
      soft: rusty('kick_24/kick', { kick: 0.7, oh: 1.4 }, [2, 3], 2),
    },
    brush: {
      ...{ kind: 'stroke', lengthS: 0.5, drive: 1.6 },
      full: rusty('snare_14/brush', { oh: 1.2, top: 0.8, btm: 0.3 }, [6, 7], 3),
      soft: rusty('snare_14/brush', { oh: 1.2, top: 0.8, btm: 0.3 }, [3, 4], 3),
    },
    // Thinner and shorter than it was played, or its ringing covers everything else.
    ride: {
      ...{ kind: 'stroke', lengthS: 1, isStereo: true, drive: 1.8, room: 0.3 },
      filters: [highPass(550), lift(900, -5, 0.8)],
      full: rusty('ride_22/rd', { oh: 1, cl: 0.6 }, [4, 5, 6], 3),
      soft: rusty('ride_22/rd', { oh: 1, cl: 0.6 }, [2, 3], 2),
    },
    pedalHat: {
      ...{ kind: 'stroke', lengthS: 0.3, filters: [highPass(200)] },
      full: rusty('hihat_14/chik', CYMBAL, [2, 3], 3),
    },
    upright: {
      ...{ kind: 'note', lengthS: 1, room: 0, filters: [highPass(32), lowPass(5000)] },
      notes: noted(
        {
          eb1_vl3_rr1: 27,
          gb1_vl3_rr1: 30,
          a1_vl3_rr1: 33,
          a1_vl3_rr2: 33,
          c2_vl3_rr1: 36,
          eb2_vl3_rr1: 39,
          gb2_vl3_rr1: 42,
          a2_vl4_rr4: 45,
        },
        doubleBass,
      ),
    },
    keys: {
      ...{ kind: 'note', lengthS: 1.8, pan: -0.15, filters: [highPass(180)] },
      notes: electricPiano({ 'G#3': 56, C4: 60, E4: 64, 'G#4': 68, C5: 72, E5: 76 }),
    },
    horn: {
      ...{ kind: 'note', isBlown: true, lengthS: 0.6, pan: 0.1, filters: [highPass(150)] },
      notes: noted(
        {
          E2_vl2_rr1: 52,
          'G#2_vl2_rr1': 56,
          C3_vl2_rr4: 60,
          E3_vl2_rr3: 64,
          'F#3_vl2_rr6': 66,
          'G#3_vl2_rr1': 68,
          C4_vl2_rr3: 72,
          D4_vl2_rr2: 74,
        },
        (name) =>
          `VCSL/Aerophones/Reed Aerophones/Tenor Saxophone/Staccato/BrettTenor_Staccato_Main_${name}.wav`,
      ),
    },
  },
};

const cumbia: KitRecipe = {
  room: [0.35, 0.1],
  sounds: {
    ...{ crash, swell, ...congas, shaker: shaker(3), clave, cowbell: cowbell(3, 2) },
    scrape: {
      ...{ kind: 'stroke', lengthS: 0.4, pan: -0.3, rate: 1.12, vary: 0.035 },
      filters: [highPass(500)],
      full: { folder: `${STRUCK}/Guiro`, files: /^Guiro_Fast/, takes: 4 },
    },
    tick: {
      ...{ kind: 'stroke', lengthS: 0.22, pan: -0.3, rate: 1.35, vary: 0.04, softShare: 0.5 },
      filters: [highPass(700)],
      full: { folder: `${STRUCK}/Guiro/Legacy`, files: /^guiro_short4?\./, takes: 3 },
      soft: { folder: `${STRUCK}/Guiro/Legacy`, files: /^guiro_short[25]\./, takes: 3 },
    },
    // No library that is free has a tambora. This is a bass drum, a little higher.
    tambora: {
      ...{ kind: 'stroke', lengthS: 0.5, drive: 1.4, rate: 1.1, vary: 0.01 },
      filters: [lift(2500, 5, 0.8)],
      full: { folder: `${DRUMS}/Bass Drum 1`, files: /_v5_/, takes: 6 },
    },
    round: {
      ...{
        kind: 'note',
        lengthS: 1.6,
        drive: 1.2,
        room: 0,
        filters: [highPass(32), lowPass(3000)],
      },
      notes: noted(
        {
          g2_vl3_rr1: 31,
          g2_vl3_rr2: 31,
          bb2_vl3_rr1: 34,
          bb2_vl3_rr2: 34,
          e3_vl3_rr1: 40,
          e3_vl3_rr2: 40,
          g3_vl3_rr1: 43,
          bb3_vl3_rr1: 46,
        },
        (name) => `${PASTA}/fetuccine/${name}.wav`,
      ),
    },
    stab: {
      ...{ kind: 'note', lengthS: 1.2, pan: 0.2, filters: [highPass(250), lowPass(4000)] },
      notes: digitalPiano({ 'G#2': 56, C3: 60, E3: 64, 'G#3': 68, C4: 72, E4: 76 }),
    },
    reed: {
      ...{ kind: 'note', isBlown: true, lengthS: 0.7, pan: -0.1, filters: [highPass(300)] },
      notes: noted(
        {
          F3_rr1: 65,
          A3_rr1: 69,
          A3_rr2: 69,
          C4_rr1: 72,
          C4_rr2: 72,
          F4_rr1: 77,
          F4_rr2: 77,
          A4_rr1: 81,
          C5_rr1: 84,
          F5_rr1: 89,
        },
        (name) =>
          `VCSL/Aerophones/Free Aerophones/Harmonica-Hohner-Special20-F/Sustains/Stac/Hohner-Special20-F_Stac_${name}.wav`,
      ),
    },
  },
};

/** The kit of the rock band, darker and closer, as if from an old record. */
const hipHop: KitRecipe = {
  room: [0.25, 0.06],
  sounds: {
    ...{ crash, swell, ...congas, tambourine, shaker: shaker(3), rim: sideStick(4) },
    deepKick: {
      ...{ kind: 'stroke', lengthS: 0.45, drive: 2.4, rate: 0.97 },
      filters: [lift(62, 4), lowPass(6500)],
      full: rusty('kick_24/kick', { kick: 1, oh: 0.35 }, [11, 12, 13], 4),
      soft: rusty('kick_24/kick', { kick: 1, oh: 0.35 }, [7, 8], 2),
    },
    rockSnare: {
      ...{ kind: 'stroke', lengthS: 0.45, isStereo: true, drive: 2.2, rate: 0.95 },
      filters: [lowPass(9000), lift(180, 3)],
      full: rusty('snare_14/center', { top: 1, btm: 0.4, oh: 0.8 }, [9, 10], 3),
      soft: rusty('snare_14/center', { top: 1, btm: 0.4, oh: 0.8 }, [3, 4], 3),
    },
    hat: {
      ...{ kind: 'stroke', lengthS: 0.25, drive: 1.4, rate: 0.95 },
      filters: [highPass(400), lowPass(9500)],
      full: rusty('hihat_14/tc', { oh: 0.6, cl: 1 }, [5, 6], 4),
      soft: rusty('hihat_14/tc', { oh: 0.6, cl: 1 }, [2, 3], 3),
    },
    upright: {
      ...{ kind: 'note', lengthS: 1.5, drive: 1.6, room: 0 },
      filters: [highPass(32), lowPass(1800), lift(75, 3)],
      notes: noted(
        {
          eb1_vl4_rr1: 27,
          gb1_vl4_rr1: 30,
          a1_vl4_rr1: 33,
          c2_vl4_rr1: 36,
          eb2_vl4_rr1: 39,
          gb2_vl4_rr1: 42,
          a2_vl4_rr4: 45,
        },
        doubleBass,
      ),
    },
    keys: {
      ...{ kind: 'note', lengthS: 2.2, pan: -0.15, filters: [highPass(180), lowPass(3500)] },
      notes: electricPiano({ C4: 60, E4: 64, 'G#4': 68, C5: 72, E5: 76 }),
    },
    bell: {
      ...{ kind: 'note', heardS: 0.5, lengthS: 1.5, pan: 0.2, filters: [highPass(300)] },
      notes: noted(
        { D4: 74, F4: 77, A4: 81, C5: 84, E5: 88 },
        (name) => `${STRUCK}/Vibraphone/Soft Mallets/Vibes_soft_${name}_v2_rr1_Main.wav`,
      ),
    },
  },
};

/** Kick and bass stay computed: on the records they come out of a machine too. */
const house: KitRecipe = {
  room: [0.35, 0.08],
  sounds: {
    ...{ crash, swell, ...congas, tambourine, clave, shaker: shaker(3) },
    clap: {
      ...{ kind: 'stroke', lengthS: 0.45, isStereo: true, vary: 0.01, room: 1.8, softShare: 0.3 },
      filters: [highPass(350)],
      full: { folder: `${STRUCK}/Claps`, files: /^Clap_rr[135]/, takes: 3 },
      soft: { folder: `${STRUCK}/Claps`, files: /^Clap_rr[246]/, takes: 3 },
    },
    hat: {
      ...{ kind: 'stroke', lengthS: 0.22, isStereo: true, drive: 2, rate: 1.06, room: 0.4 },
      filters: [highPass(500)],
      full: rusty('hihat_14/tc', CYMBAL, [6, 7], 4),
      soft: rusty('hihat_14/tc', CYMBAL, [3, 4], 3),
    },
    openHat: {
      ...{ kind: 'stroke', lengthS: 0.35, isStereo: true, drive: 2.2, rate: 1.06, room: 0.4 },
      filters: [highPass(500)],
      full: rusty('hihat_14/open', CYMBAL, [3, 4], 5),
    },
    stab: {
      ...{ kind: 'note', lengthS: 1.8, drive: 1.5, filters: [highPass(220)] },
      notes: digitalPiano({
        'G#2': 56,
        C3: 60,
        E3: 64,
        'G#3': 68,
        C4: 72,
        E4: 76,
        'G#4': 80,
        C5: 84,
      }),
    },
  },
};

/** Kick and sub bass stay computed, for the same reason. */
const urban: KitRecipe = {
  room: [0.3, 0.06],
  sounds: {
    ...{ crash, swell, ...congas, tambourine, clave, shaker: shaker(4), rim: sideStick(4) },
    tightSnare: {
      ...{ kind: 'stroke', lengthS: 0.24, isStereo: true, drive: 1.8, rate: 1.3 },
      filters: [highPass(150)],
      full: rusty('snare_14/rimshot', { top: 1, btm: 0.5, oh: 0.6 }, [5, 6], 4),
      soft: rusty('snare_14/center', { top: 1, btm: 0.5, oh: 0.6 }, [4, 5], 3),
    },
    pluck: {
      ...{ kind: 'note', lengthS: 0.8, pan: -0.15, filters: [highPass(220)] },
      notes: noted(
        { 'G#1': 56, C2: 60, E2: 64, 'G#2': 68, C3: 72, E3: 76 },
        (name) => `${TX81Z}/Clavisynth/Clavisynth_${name}_vl3.wav`,
      ),
    },
    mallet: {
      ...{ kind: 'note', lengthS: 0.8, pan: 0.2, filters: [highPass(250)] },
      notes: noted(
        { 'C#3': 61, F3: 65, C4: 72, F4: 77, C5: 84 },
        (name) => `${STRUCK}/Balafon/Hard Mallet/EthnicXylo_hardM_${name}_vl2_rr1_Mid.wav`,
      ),
    },
  },
};

function spaghetti(name: string): string {
  return `${PASTA}/spaghetti/${name}.wav`;
}

function doubleBass(name: string): string {
  return `${MEAT}/${name}.wav`;
}

/** Drum and bass has no kit: nearly every sound of it comes out of a machine. */
export const KIT_RECIPES: Partial<Readonly<Record<Genre, KitRecipe>>> = {
  ...{ rock, jazz, cumbia, hipHop, house, urban },
};
