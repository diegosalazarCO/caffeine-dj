import { Worker } from 'node:worker_threads';
import type { MeasuredTrack } from '../src/core/bridge-api.ts';
import { filterLog, probe } from '../shared/ffmpeg.ts';
import { loudnessFilter, readLoudness } from '../shared/loudness.ts';
import { findBeat } from './beat.ts';

/** Raise it when the numbers would come out different, and every track is measured again. */
export const ANALYSIS_VERSION = 1;

/** Stands in for the minus infinity of digital silence, which JSON would turn into null. */
const SILENCE_DB = -120;

export interface AnalysedFile extends MeasuredTrack {
  title?: string;
  artist?: string;
}

/** Slow and blocking. Everyone but the worker calls `analyseInBackground`. */
export function analyseFile(file: string): AnalysedFile {
  const { durationS, tags } = probe(file);
  const { integratedLufs, peakDb } = readLoudness(filterLog(file, loudnessFilter('sample')));
  if (![durationS, integratedLufs].every(Number.isFinite)) throw new Error(`No audio in ${file}`);
  return {
    durationS,
    integratedLufs,
    samplePeakDb: Math.max(peakDb, SILENCE_DB),
    beat: findBeat(file),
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
