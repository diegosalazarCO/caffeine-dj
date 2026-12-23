import { BASS_VOICES } from './basses.ts';
import { DRUM_VOICES } from './drums.ts';
import type { Voice } from './tones.ts';

export { BASS_HZ } from './basses.ts';

/** The sounds of our own band. They are made here, so no recording and no licence is involved. */
export type Drum = keyof typeof DRUM_VOICES;
export type Bass = keyof typeof BASS_VOICES;
export type Instrument = Drum | Bass;

const VOICES: Readonly<Record<Instrument, Voice>> = { ...DRUM_VOICES, ...BASS_VOICES };
export const INSTRUMENTS = Object.keys(VOICES) as readonly Instrument[];
export const BASSES = Object.keys(BASS_VOICES) as readonly Bass[];

/** Whatever is left of a sound at its end goes away without a click. */
const END_FADE_S = 0.01;

/** One full stroke, in stereo. The same every time. */
export function strike(instrument: Instrument, sampleRate: number): Float32Array<ArrayBuffer>[] {
  const { lengthS, sides } = VOICES[instrument];
  const frames = Math.round(lengthS * sampleRate);
  return ([-1, 1] as const).map((side) => {
    const sound = sides(sampleRate, side);
    return Float32Array.from({ length: frames }, (_, i) => {
      const age = i / sampleRate;
      return sound(age) * Math.min(1, (lengthS - age) / END_FADE_S);
    });
  });
}
