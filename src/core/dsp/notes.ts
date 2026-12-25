// What plays the chords and the tunes of our own band. Each is made at one note and played faster or slower for the others.
import { noiseOf, sine, type Voice } from './tones.ts';

/** The note that all of them are made at but the guitars, which play an octave lower. */
const HIGH_HZ = 220;
const GUITAR_HZ = 110;
/** Root, fifth and octave through one amplifier. */
const POWER_CHORD = [1, 1.498, 2];

interface Tone {
  readonly lengthS: number;
  readonly hz?: number;
  /** One tone bends another one that swings so many times as fast. That is what gives it overtones. */
  readonly ratio: number;
  /** How bright it begins, and how fast it gets round. */
  readonly index: number;
  readonly edge: number;
  /** How fast it fades. */
  readonly fall: number;
  readonly attackS?: number;
  /** All that sounds with one stroke, as multiples of the note. */
  readonly chord?: readonly number[];
  /** Hammer, breath or pick. */
  readonly hiss?: number;
  readonly drive?: number;
  readonly level: number;
}

/** The same on both sides, so that nothing is lost where a speaker adds them up. */
function tone({
  lengthS,
  hz = HIGH_HZ,
  ratio,
  index,
  edge,
  fall,
  attackS = 0.002,
  chord = [1],
  hiss = 0,
  drive,
  level,
}: Tone): Voice {
  return {
    lengthS,
    hz,
    sides: () => {
      const noise = noiseOf(5);
      return (age) => {
        // In turns, as `sine` counts them.
        const bend = (index / (2 * Math.PI)) * Math.exp(-age * edge);
        let sum = 0;
        for (const part of chord)
          sum += sine(hz * part * age + bend * sine(ratio * hz * part * age));
        const body =
          (sum / chord.length) * Math.exp(-age * fall) + hiss * noise() * Math.exp(-age * 60);
        return level * Math.min(1, age / attackS) * (drive ? Math.tanh(drive * body) : body);
      };
    },
  };
}

export const NOTE_VOICES = {
  // Guitars: muted by the hand, ringing, and one string alone
  chug: tone({
    lengthS: 0.35,
    ...{ hz: GUITAR_HZ, chord: POWER_CHORD, drive: 3 },
    ...{ ratio: 1, index: 2.2, edge: 14, fall: 16, level: 0.5 },
  }),
  strum: tone({
    lengthS: 2.4,
    ...{ hz: GUITAR_HZ, chord: POWER_CHORD, drive: 3 },
    ...{ ratio: 1, index: 2, edge: 1.5, fall: 1.1, level: 0.42 },
  }),
  twang: tone({
    lengthS: 1.4,
    ...{ ratio: 1, index: 2.4, edge: 2, fall: 1.6, drive: 2.5, level: 0.5 },
  }),

  // Keys: an electric piano, the piano of house, and a synthesizer that is plucked
  keys: tone({ lengthS: 2.4, ratio: 1, index: 0.9, edge: 3, fall: 1.5, level: 0.5 }),
  stab: tone({ lengthS: 1.8, ratio: 1, index: 1.3, edge: 6, fall: 2.6, hiss: 0.05, level: 0.5 }),
  pluck: tone({ lengthS: 0.8, ratio: 2, index: 1.8, edge: 14, fall: 6, level: 0.5 }),

  // Metal and wood under a mallet
  bell: tone({ lengthS: 1.6, ratio: 3.5, index: 1.2, edge: 5, fall: 2.4, level: 0.45 }),
  mallet: tone({ lengthS: 0.7, ratio: 4, index: 0.7, edge: 30, fall: 7, level: 0.55 }),

  // Breath: a saxophone, and a harmonica or an accordion
  horn: tone({
    lengthS: 0.8,
    ...{ ratio: 1, index: 2, edge: 3, fall: 3, attackS: 0.02, hiss: 0.04, level: 0.45 },
  }),
  reed: tone({
    lengthS: 0.6,
    ...{ ratio: 2, index: 1.5, edge: 0, fall: 1, attackS: 0.012, level: 0.4 },
  }),
} satisfies Record<string, Voice>;
