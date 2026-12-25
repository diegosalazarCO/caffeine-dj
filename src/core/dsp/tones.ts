// What the sounds of our own band are made of.
import { seededRandom } from '../lib/random.ts';

/** Sound of one side, called once per frame in order. `side` is -1 on the left and 1 on the right. */
export type Sides = (sampleRate: number, side: -1 | 1) => (age: number) => number;

export interface Voice {
  readonly lengthS: number;
  /** The note that it is made at. Left out for what has none. */
  readonly hz?: number;
  /** Where it is loudest, for what swells. */
  readonly peakS?: number;
  readonly sides: Sides;
}

export const square = (turns: number) => (turns % 1 < 0.5 ? 1 : -1);
export const saw = (turns: number) => 2 * (turns % 1) - 1;
export const sine = (turns: number) => Math.sin(2 * Math.PI * turns);

export function noiseOf(seed: number): () => number {
  const random = seededRandom(seed);
  return () => 2 * random() - 1;
}

/** The gentlest filters there are, 6 dB an octave. */
export function lowPass(hz: number, sampleRate: number): (x: number) => number {
  const pull = 1 - Math.exp((-2 * Math.PI * hz) / sampleRate);
  let level = 0;
  return (x) => (level += pull * (x - level));
}

export function highPass(hz: number, sampleRate: number): (x: number) => number {
  const low = lowPass(hz, sampleRate);
  return (x) => x - low(x);
}
