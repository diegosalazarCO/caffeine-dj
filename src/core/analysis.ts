// The one analyser, for the Mac and the scripts, so that a track has the same beat everywhere.
import { attackCurve } from './analysis/attacks.ts';
import { barLevels } from './analysis/bar-levels.ts';
import type { Senses } from './analysis/bars.ts';
import { findCues, firstLine, MIX_BARS } from './analysis/cues.ts';
import { hearHarmony } from './analysis/harmony.ts';
import { ANALYSIS_RATE, endOfMusic, hear } from './analysis/hearing.ts';
import { findKey } from './analysis/key-finder.ts';
import { findOnsets } from './analysis/onsets.ts';
import { findRhythm, type Rhythm } from './analysis/rhythm.ts';
import { asShare } from './lib/share.ts';
import { roundTo } from './lib/stats.ts';
import { hasClearBeat, type BeatGrid, type Cues, type TrackAnalysis } from './track.ts';

/** Raise it when results change, of this or of `describeSound`, so that stored ones are thrown away. */
export const ANALYSER_VERSION = 5;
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

/** Up to the first clearness a map only guesses, and from the second on it is as good as a machine's grid. */
const GUESSED = 0.4;
const CERTAIN = 0.9;

/** Takes seconds, and blocks while it works. */
export function analyseMusic(mono: Float32Array): MusicFacts {
  const heard = hear(mono);
  const musicEndS = endOfMusic(heard, mono.length / ANALYSIS_RATE);
  const senses: Senses = { heard, onsets: findOnsets(heard), harmony: hearHarmony(mono) };
  const key = findKey(senses.harmony);
  const found = findRhythm(senses, attackCurve(mono), musicEndS);
  if (!found) return { musicEndS, ...(key && { key }), grid: NO_BEAT };
  const rhythm = fromBar(firstLine(barsOf(found), senses), found);
  const cues = findCues(barsOf(rhythm), senses, (from, to) => clearnessOf(rhythm, from, to));
  const grid = gridOf(rhythm, cues);
  const levels = hasClearBeat({ grid }) && barLevels(mono, { grid, musicEndS });
  return { musicEndS, ...(key && { key }), grid, cues, ...(levels && { levels }) };
}

const barsOf = ({ beatsS, beatsPerBar }: Rhythm) =>
  beatsS.filter((_, beat) => beat % beatsPerBar === 0);

/** Counts the bars from another one. */
function fromBar(bar: number, rhythm: Rhythm): Rhythm {
  const { beatsS, clear, beatsPerBar } = rhythm;
  const skipped = bar * beatsPerBar;
  return {
    ...{ ...rhythm, beatsS: beatsS.slice(skipped) },
    ...(clear && { clear: clear.slice(skipped) }),
  };
}

/** How clear the beat is at its worst moment from one bar to another. A machine keeps the time everywhere. */
function clearnessOf({ clear = [], beatsPerBar }: Rhythm, fromBar: number, toBar: number): number {
  return Math.min(1, ...clear.slice(fromBar * beatsPerBar, toBar * beatsPerBar));
}

/** One shaky break does not spoil a song. What counts is how clear a map is where the DJ mixes. */
function confidenceOf(rhythm: Rhythm, { mixInBar = 0, mixOutBar }: Cues): number {
  const lastMix = Math.max(0, barsOf(rhythm).length - 1 - MIX_BARS);
  const places = [mixInBar, mixOutBar ?? lastMix];
  const clear = Math.min(...places.map((bar) => clearnessOf(rhythm, bar, bar + MIX_BARS)));
  return roundTo(rhythm.confidence * asShare((clear - GUESSED) / (CERTAIN - GUESSED)), 3);
}

function gridOf(rhythm: Rhythm, cues: Cues): BeatGrid {
  const { beatsS, fixed, beatsPerBar, feel } = rhythm;
  // The first beat can fall a hair before the file.
  const firstDownbeatS = Math.max(0, beatsS[0]!);
  const rest = { confidence: confidenceOf(rhythm, cues), beatsPerBar, feel };
  if (fixed) return { bpm: fixed.bpm, firstDownbeatS, ...rest };
  const map = beatsS.map((atS) => roundTo(Math.max(0, atS), 3));
  const bpm = (60 * (map.length - 1)) / (map.at(-1)! - map[0]!);
  return { bpm, firstDownbeatS: map[0]!, ...rest, beatsS: map };
}
