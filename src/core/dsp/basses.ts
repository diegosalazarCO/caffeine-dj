// The basses of our own band. Each plays one long note, and is played faster or slower for the others. The low note is
// the same on both sides, or it would be lost where a speaker adds them up.
import { highPass, lowPass, saw, sine, type Voice } from './tones.ts';

/** The note that every bass is made at. */
export const BASS_HZ = 55;
const LENGTH_S = 2.4;

interface StringBass {
  /** Where on the string the finger is, from the bridge to the middle. */
  readonly at: number;
  /** How quickly the overtones get weaker: 1 is bright, 2 is round. */
  readonly tilt: number;
  /** How fast the note fades, and how much faster each overtone does. */
  readonly fall: number;
  readonly overtoneFall: number;
  readonly drive: number;
  readonly level: number;
}

const OVERTONES = 14;

/** A plucked string: overtones that fade one after the other, the highest first. */
function string({ at, tilt, fall, overtoneFall, drive, level }: StringBass): Voice {
  const strengths = Array.from(
    { length: OVERTONES },
    (_, i) => Math.sin((i + 1) * Math.PI * at) / (i + 1) ** tilt,
  );
  return {
    lengthS: LENGTH_S,
    hz: BASS_HZ,
    sides: () => (age) => {
      let sum = 0;
      for (let n = 1; n <= OVERTONES; n++)
        sum +=
          strengths[n - 1]! * sine(n * BASS_HZ * age) * Math.exp(-age * (fall + overtoneFall * n));
      return level * Math.tanh(drive * sum);
    },
  };
}

export const BASS_VOICES = {
  /** The growl of drum and bass: saws a little out of tune with each other, over a clean low note. */
  growl: {
    lengthS: LENGTH_S,
    hz: BASS_HZ,
    sides: (sampleRate, side) => {
      const soften = [lowPass(700, sampleRate), lowPass(700, sampleRate)];
      const thin = [highPass(150, sampleRate), highPass(150, sampleRate)];
      const detune = [1, side < 0 ? 1.011 : 0.988];
      return (age) => {
        const saws = detune.reduce((sum, ratio) => sum + saw(BASS_HZ * ratio * age), 0);
        const growl = [...soften, ...thin].reduce((x, filter) => filter(x), saws);
        return 0.6 * sine(BASS_HZ * age) + 0.42 * Math.tanh(1.6 * growl);
      };
    },
  },
  /** An electric bass with a pick, through an amplifier that is a little too small. */
  picked: string({ at: 0.13, tilt: 0.75, fall: 0.7, overtoneFall: 0.35, drive: 1.9, level: 0.75 }),
  /** A double bass under a finger. */
  upright: string({ at: 0.31, tilt: 1.35, fall: 1.7, overtoneFall: 1.1, drive: 1.1, level: 0.85 }),
  /** An electric bass under a thumb. */
  round: string({ at: 0.24, tilt: 1.2, fall: 1.1, overtoneFall: 0.8, drive: 1.3, level: 0.8 }),
  /** The long low note of a drum machine, bent enough for a phone to play its overtones. */
  sub: {
    lengthS: LENGTH_S,
    hz: BASS_HZ,
    sides: () => (age) => {
      const note = sine(BASS_HZ * age) * Math.exp(-age * 1.1);
      return 0.85 * Math.tanh(1.7 * note + 0.35 * note * note);
    },
  },
  /** The short, soft synthesizer of house. */
  synth: {
    lengthS: LENGTH_S,
    hz: BASS_HZ,
    sides: (sampleRate) => {
      const soften = [lowPass(420, sampleRate), lowPass(420, sampleRate)];
      return (age) => {
        const edge = soften.reduce((x, filter) => filter(x), saw(BASS_HZ * age));
        return 0.75 * Math.tanh(1.5 * (0.55 * sine(BASS_HZ * age) + 0.8 * edge));
      };
    },
  },
} satisfies Record<string, Voice>;
