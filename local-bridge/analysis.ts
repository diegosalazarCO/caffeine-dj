import { Worker } from 'node:worker_threads';
import { decodeMono, filterLog, probe } from '../shared/ffmpeg.ts';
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

/** Slow and blocking. Everyone but the worker calls `analyseInBackground`. */
export function analyseFile(file: string): AnalysedFile {
  const { tags } = probe(file);
  const { integratedLufs, peakDb } = readLoudness(filterLog(file, loudnessFilter('sample')));
  if (!Number.isFinite(integratedLufs)) throw new Error(`No audio in ${file}`);
  return {
    analysis: {
      version: ANALYSER_VERSION,
      integratedLufs,
      samplePeakDb: Math.max(peakDb, SILENCE_DB),
      ...analyseMusic(decodeMono(file, ANALYSIS_RATE)),
    },
    ...(tags.title && { title: tags.title }),
    ...(tags.artist && { artist: tags.artist }),
  };
}

/** Off the main thread, because running ffmpeg would hold up every song the server is sending. */
export function analyseInBackground(file: string): Promise<AnalysedFile> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./analysis-worker.ts', import.meta.url), {
      workerData: file,
    });
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', () => reject(new Error(`Nothing came back for ${file}`)));
  });
}
