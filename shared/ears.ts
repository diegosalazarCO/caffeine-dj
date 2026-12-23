import { readFileSync } from 'node:fs';
import { hear } from '../src/core/analysis/ears.ts';
import { describeSound } from '../src/core/analysis/sound.ts';
import type { Sound } from '../src/core/track.ts';

/** What the listening model has learned. Copied, because Node may hand out a file as a piece of a larger buffer. */
const WEIGHTS = new Uint8Array(readFileSync(new URL('./ears/musicnn.bin', import.meta.url))).buffer;

/** What the model hears in a whole song at ANALYSIS_RATE. Takes about a second for the usual five `moments`. */
export function heardIn(mono: Float32Array, moments?: number): ReadonlyMap<string, number> {
  return hear(mono, WEIGHTS, moments);
}

/** What a song is like, from which `mood.ts` makes its moods. */
export function soundOf(mono: Float32Array, moments?: number): Sound {
  return describeSound(mono, heardIn(mono, moments));
}
