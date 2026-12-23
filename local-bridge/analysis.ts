import { readFileSync } from 'node:fs';
import { decodeMonoWithLog, probe } from '../shared/ffmpeg.ts';
import { loudnessFilter, readLoudness } from '../shared/loudness.ts';
import { analyseMusic, ANALYSER_VERSION, ANALYSIS_RATE } from '../src/core/analysis.ts';
import { hear } from '../src/core/analysis/ears.ts';
import { describeSound } from '../src/core/analysis/sound.ts';
import type { TrackAnalysis } from '../src/core/track.ts';

/** Stands in for the minus infinity of digital silence, which JSON would turn into null. */
const SILENCE_DB = -120;
/** What the listening model has learned. Copied, because Node may hand out a file as a piece of a larger buffer. */
const EARS = new Uint8Array(readFileSync(new URL('./ears/musicnn.bin', import.meta.url))).buffer;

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
      sound: describeSound(mono, hear(mono, EARS)),
    },
    ...(tags.title && { title: tags.title }),
    ...(tags.artist && { artist: tags.artist }),
  };
}
