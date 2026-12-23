// Hearing: how loud every part of the spectrum is, many times a second.
import { PowerSpectrum } from '../lib/fft.ts';
import { quantile } from '../lib/stats.ts';

export const ANALYSIS_RATE = 22_050;
const WINDOW = 1024;
/** A frame every 11.6 ms. */
const HOP = 256;
export const FRAMES_PER_S = ANALYSIS_RATE / HOP;
/** An attack is heard in the middle of a frame. */
const FRAME_CENTRE_S = WINDOW / 2 / ANALYSIS_RATE;
const BANDS_PER_OCTAVE = 12;

/** The first bin of every band, and the end of the last: single bins at the bottom, then semitones. */
const EDGES: readonly number[] = (() => {
  const edges = [1];
  for (let from = 1; from < WINDOW / 2; from = edges.at(-1)!) {
    const next = Math.max(from + 1, Math.round(from * 2 ** (1 / BANDS_PER_OCTAVE)));
    edges.push(Math.min(WINDOW / 2, next));
  }
  return edges;
})();
export const BANDS = EDGES.length - 1;

export interface Hearing {
  readonly frames: number;
  /** BANDS values per frame: loudness as an ear would have it, compared with the loud parts of the song. */
  readonly levels: Float32Array;
  /** All of the sound in each frame, not compressed. */
  readonly power: Float64Array;
}

export function hear(mono: Float32Array): Hearing {
  const spectrum = new PowerSpectrum(WINDOW);
  const bins = new Float64Array(spectrum.bins);
  const frames = Math.max(0, Math.floor((mono.length - WINDOW) / HOP) + 1);
  const levels = new Float32Array(frames * BANDS);
  const power = new Float64Array(frames);
  for (let frame = 0; frame < frames; frame++) {
    spectrum.read(mono, frame * HOP, bins);
    for (let band = 0; band < BANDS; band++) {
      let sum = 0;
      for (let bin = EDGES[band]!; bin < EDGES[band + 1]!; bin++) sum += bins[bin]!;
      levels[frame * BANDS + band] = sum;
      power[frame] = power[frame]! + sum;
    }
  }
  const scale = 1000 / Math.sqrt(quantile(power, 0.9) || 1);
  for (let i = 0; i < levels.length; i++) levels[i] = Math.log1p(scale * Math.sqrt(levels[i]!));
  return { frames, levels, power };
}

export function bandAt(hz: number): number {
  const bin = (hz * WINDOW) / ANALYSIS_RATE;
  return Math.max(0, EDGES.findIndex((edge) => edge > bin) - 1);
}

/** The frame in whose middle a moment lies. */
export function frameAt(atS: number): number {
  return Math.round((atS - FRAME_CENTRE_S) * FRAMES_PER_S);
}

export function secondsAt(frame: number): number {
  return frame / FRAMES_PER_S + FRAME_CENTRE_S;
}

/** When the first sound is heard that is not much softer than the song. */
export function startOfMusic({ power }: Hearing): number {
  const clear = quantile(power, 0.9) * 1e-3;
  return secondsAt(power.findIndex((value) => value > clear));
}

/** Where the music ends: from there on it stays 40 dB below the loud parts. 0 for silence. */
export function endOfMusic({ power }: Hearing, lengthS: number): number {
  const audible = quantile(power, 0.9) * 1e-4;
  const last = power.findLastIndex((value) => value > audible);
  return last < 0 ? 0 : Math.min(lengthS, secondsAt(last) + FRAME_CENTRE_S);
}
