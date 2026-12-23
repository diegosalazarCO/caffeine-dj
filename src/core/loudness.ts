import type { TrackAnalysis } from './track.ts';

const TARGET_LUFS = -14;
const MIN_TRIM_DB = -12;
const MAX_TRIM_DB = 6;
/** The highest sample may not pass this after the trim. */
const PEAK_CEILING_DB = -1;

/** Gain that brings a track to the common loudness without pushing its peaks into the limiter. */
export function trimDb({ integratedLufs, samplePeakDb }: TrackAnalysis): number {
  const wanted = Math.min(MAX_TRIM_DB, Math.max(MIN_TRIM_DB, TARGET_LUFS - integratedLufs));
  return Math.min(wanted, PEAK_CEILING_DB - samplePeakDb);
}
