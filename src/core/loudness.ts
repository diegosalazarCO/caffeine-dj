import type { TrackAnalysis } from './track.ts';

/** The common loudness of all songs. */
export const TARGET_LUFS = -14;
const MIN_TRIM_DB = -12;
const MAX_TRIM_DB = 6;
/**
 * The highest sample may not pass this after the trim. The limiter holds everything at -1, so it may take 2 dB off a few
 * strokes. Without that, one of them would decide how loud a whole song is.
 */
const PEAK_CEILING_DB = 1;

/** How loud a whole track is when it plays. */
export const heardLufs = (track: TrackAnalysis): number => track.integratedLufs + trimDb(track);

/** Gain that brings a track to the common loudness without leaving too much of it to the limiter. */
export function trimDb({ integratedLufs, samplePeakDb }: TrackAnalysis): number {
  const wanted = Math.min(MAX_TRIM_DB, Math.max(MIN_TRIM_DB, TARGET_LUFS - integratedLufs));
  return Math.min(wanted, PEAK_CEILING_DB - samplePeakDb);
}
