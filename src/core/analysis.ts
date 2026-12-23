// The one analyser, for the browser, the Mac and the scripts, so that a track has the same beat everywhere.
import { attackCurve } from './analysis/attacks.ts';
import type { Senses } from './analysis/bars.ts';
import { findCues } from './analysis/cues.ts';
import { hearHarmony } from './analysis/harmony.ts';
import { ANALYSIS_RATE, endOfMusic, hear } from './analysis/hearing.ts';
import { findKey } from './analysis/key-finder.ts';
import { findOnsets } from './analysis/onsets.ts';
import { findRhythm, type Rhythm } from './analysis/rhythm.ts';
import { roundTo } from './lib/stats.ts';
import type { BeatGrid, TrackAnalysis } from './track.ts';

/** Raise it when results change, of this or of `describeSound`, so that stored ones are thrown away. */
export const ANALYSER_VERSION = 2;
/** Samples per second of the mono audio it takes. */
export { ANALYSIS_RATE };

/** Everything that can be heard in the music itself. Loudness is measured by whoever decodes the file. */
export type MusicFacts = Omit<TrackAnalysis, 'version' | 'integratedLufs' | 'samplePeakDb'>;

const NO_BEAT: BeatGrid = {
  bpm: 120,
  firstDownbeatS: 0,
  confidence: 0,
  beatsPerBar: 4,
  feel: 'straight',
};

/** Takes seconds, and blocks while it works. */
export function analyseMusic(mono: Float32Array): MusicFacts {
  const heard = hear(mono);
  const musicEndS = endOfMusic(heard, mono.length / ANALYSIS_RATE);
  const senses: Senses = { heard, onsets: findOnsets(heard), harmony: hearHarmony(mono) };
  const key = findKey(senses.harmony);
  const rhythm = findRhythm(senses, attackCurve(mono), musicEndS);
  if (!rhythm) return { musicEndS, ...(key && { key }), grid: NO_BEAT };
  const barsS = rhythm.beatsS.filter((_, beat) => beat % rhythm.beatsPerBar === 0);
  return {
    musicEndS,
    ...(key && { key }),
    grid: gridOf(rhythm),
    cues: findCues(barsS, senses),
  };
}

function gridOf({ beatsS, fixed, beatsPerBar, feel, confidence }: Rhythm): BeatGrid {
  // The first beat can fall a hair before the file.
  const firstDownbeatS = Math.max(0, beatsS[0]!);
  const rest = { confidence, beatsPerBar, feel };
  if (fixed) return { bpm: fixed.bpm, firstDownbeatS, ...rest };
  const map = beatsS.map((atS) => roundTo(Math.max(0, atS), 3));
  const bpm = (60 * (map.length - 1)) / (map.at(-1)! - map[0]!);
  return { bpm, firstDownbeatS: map[0]!, ...rest, beatsS: map };
}
