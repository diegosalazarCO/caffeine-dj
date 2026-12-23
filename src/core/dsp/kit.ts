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

/** A phone makes so many samples in a few milliseconds. */
const PART_FRAMES = 2048;

/** One full stroke, in stereo. The same every time. */
export function strike(instrument: Instrument, sampleRate: number): Float32Array<ArrayBuffer>[] {
  const parts = strikeInParts(instrument, sampleRate);
  for (;;) {
    const { done, value } = parts.next();
    if (done) return value;
  }
}

/** The same, with a rest after each part, in which a page can draw. */
export function* strikeInParts(
  instrument: Instrument,
  sampleRate: number,
): Generator<void, Float32Array<ArrayBuffer>[]> {
  const { lengthS, sides } = VOICES[instrument];
  const both: Float32Array<ArrayBuffer>[] = [];
  for (const side of [-1, 1] as const) {
    const sound = sides(sampleRate, side);
    const samples = new Float32Array(Math.round(lengthS * sampleRate));
    for (let i = 0; i < samples.length; i++) {
      const age = i / sampleRate;
      samples[i] = sound(age) * Math.min(1, (lengthS - age) / END_FADE_S);
      if (i % PART_FRAMES === PART_FRAMES - 1) yield;
    }
    both.push(samples);
  }
  return both;
}
