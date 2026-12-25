import { BASS_VOICES } from './basses.ts';
import { DRUM_VOICES } from './drums.ts';
import { NOTE_VOICES } from './notes.ts';
import type { Voice } from './tones.ts';

export { BASS_HZ } from './basses.ts';

/** The sounds of our own band, computed. They play wherever a genre has no recordings. */
export type Drum = keyof typeof DRUM_VOICES;
export type Bass = keyof typeof BASS_VOICES;
/** Plays chords or a tune. */
export type Melodic = keyof typeof NOTE_VOICES;
export type Instrument = Drum | Bass | Melodic;

const VOICES: Readonly<Record<Instrument, Voice>> = {
  ...DRUM_VOICES,
  ...BASS_VOICES,
  ...NOTE_VOICES,
};
export const INSTRUMENTS = Object.keys(VOICES) as readonly Instrument[];
export const BASSES = Object.keys(BASS_VOICES) as readonly Bass[];

/** The pitch at which a voice is made. Null for what has none. */
export function madeAtHz(instrument: Instrument): number | null {
  return VOICES[instrument].hz ?? null;
}

/** Seconds from its start to its loudest moment, for what swells. Else 0. */
export function peakS(instrument: Instrument): number {
  return VOICES[instrument].peakS ?? 0;
}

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
