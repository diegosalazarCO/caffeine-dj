import { soundOf } from '../shared/ears.ts';
import { decodeMonoWithLog, probe } from '../shared/ffmpeg.ts';
import { loudnessFilter, readLoudness } from '../shared/loudness.ts';
import { analyseMusic, ANALYSER_VERSION, ANALYSIS_RATE } from '../src/core/analysis.ts';
import type { TrackAnalysis } from '../src/core/track.ts';

/** Stands in for the minus infinity of digital silence, which JSON would turn into null. */
const SILENCE_DB = -120;

export interface AnalysedFile {
  analysis: TrackAnalysis;
  title?: string;
  artist?: string;
}

/** Slow and blocking. Everyone but the worker threads goes through `backgroundAnalyser`. */
export function analyseFile(file: string): AnalysedFile {
  const { tags } = probe(file);
  const { mono, log } = decodeMonoWithLog(file, ANALYSIS_RATE, loudnessFilter('sample'));
  const { integratedLufs, peakDb } = readLoudness(log);
  if (!Number.isFinite(integratedLufs)) throw new Error(`No audio in ${file}`);
  return {
    analysis: {
      version: ANALYSER_VERSION,
      integratedLufs,
      samplePeakDb: Math.max(peakDb, SILENCE_DB),
      ...analyseMusic(mono),
      sound: soundOf(mono),
    },
    ...(tags.title && { title: tags.title }),
    ...(tags.artist && { artist: tags.artist }),
  };
}
