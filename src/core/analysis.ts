// The one analyser, for the browser, the Mac and the scripts, so that a track has the same beat everywhere.
import type { TrackAnalysis } from './track.ts';

/** Raise it when results change, so that stored ones are thrown away. */
export const ANALYSER_VERSION = 2;
/** Samples per second of the mono audio it takes. */
export const ANALYSIS_RATE = 22_050;

/** Everything that can be heard in the music itself. Loudness is measured by whoever decodes the file. */
export type MusicFacts = Omit<TrackAnalysis, 'version' | 'integratedLufs' | 'samplePeakDb'>;

/** Takes seconds, and blocks while it works. */
export function analyseMusic(mono: Float32Array): MusicFacts {
  // To be written: this knows nothing yet, so every mix is a plain fade.
  return {
    musicEndS: mono.length / ANALYSIS_RATE,
    grid: { bpm: 120, firstDownbeatS: 0, confidence: 0, beatsPerBar: 4, feel: 'straight' },
  };
}
