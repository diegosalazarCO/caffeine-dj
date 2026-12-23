// The ears: a small open model listens to a song and says which kinds of music and which moods it hears.
import { ANALYSIS_RATE } from '../analysis.ts';
import { readModel } from './ears/model.ts';
import { musicnn } from './ears/musicnn.ts';
import { EARS_RATE, PICTURE_SAMPLES, pictureMaker } from './ears/picture.ts';
import { resampler } from './ears/resample.ts';

/** How many moments of a song to listen to, each 3 seconds long. Enough for a library of thousands. */
const MOMENTS = 5;
/** Of the song, at either end: an intro or a fade-out says little about the rest. */
const EDGE = 0.05;

/**
 * How sure the model is of each tag it knows, such as "electronic" or "sad", from 0 to 1 and averaged over the song.
 * `mono` is a whole song at ANALYSIS_RATE, and `weights` the file shared/ears/musicnn.bin. Takes about a second,
 * and blocks while it works. More `moments` take longer, and say more about a song whose parts differ.
 */
export function hear(
  mono: Float32Array,
  weights: ArrayBuffer,
  moments = MOMENTS,
): ReadonlyMap<string, number> {
  const model = readModel(weights);
  const resample = resampler(ANALYSIS_RATE, EARS_RATE);
  const draw = pictureMaker();
  const starts = momentStarts((mono.length * EARS_RATE) / ANALYSIS_RATE, moments);

  const totals = new Float64Array(model.names.length);
  for (const start of starts) {
    const scores = musicnn(model, draw(resample(mono, start, PICTURE_SAMPLES)));
    scores.forEach((score, i) => (totals[i]! += score));
  }
  return new Map(model.names.map((name, i) => [name, totals[i]! / starts.length]));
}

/** Spreads the moments evenly. A song shorter than one moment gets silence on both sides. */
function momentStarts(songSamples: number, moments: number): number[] {
  const edge = songSamples * EDGE;
  const body = songSamples - 2 * edge;
  const count = Math.min(moments, Math.max(1, Math.floor(body / PICTURE_SAMPLES)));
  return Array.from({ length: count }, (_, i) =>
    Math.round(edge + (body / count) * (i + 0.5) - PICTURE_SAMPLES / 2),
  );
}
