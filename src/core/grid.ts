import { hasClearBeat, type BeatGrid, type TrackAnalysis } from './track.ts';

/** Phrase positions, loops and plans are all counted in these. A bar has `grid.beatsPerBar` beats. */
export const PHRASE_BARS = 8;
/** Music is made in groups of four bars, and bar 0 begins one. */
export const LINE_BARS = 4;
/** Beyond this bar, too much of a song would be skipped to begin with its drop. */
const LATEST_LANDING_BAR = 32;

/** Second in the file where a beat falls. Beat 0 is the first downbeat; fractions lie between beats. */
export function sourceAtBeat(grid: BeatGrid, beat: number): number {
  const map = beatMap(grid);
  if (!map) return grid.firstDownbeatS + (beat * 60) / grid.bpm;
  const edge = Math.min(Math.max(beat, 0), map.length - 1);
  const before = Math.min(Math.floor(edge), map.length - 2);
  const mapped = map[before]! + (edge - before) * (map[before + 1]! - map[before]!);
  // Outside the map the average tempo carries on.
  return mapped + ((beat - edge) * 60) / grid.bpm;
}

/** The inverse of sourceAtBeat. */
export function beatAtSource(grid: BeatGrid, sourceS: number): number {
  const map = beatMap(grid);
  if (!map) return ((sourceS - grid.firstDownbeatS) * grid.bpm) / 60;
  const last = map.length - 1;
  if (sourceS <= map[0]!) return ((sourceS - map[0]!) * grid.bpm) / 60;
  if (sourceS >= map[last]!) return last + ((sourceS - map[last]!) * grid.bpm) / 60;
  let low = 0;
  let high = last;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (map[middle]! <= sourceS) low = middle;
    else high = middle;
  }
  return low + (sourceS - map[low]!) / (map[high]! - map[low]!);
}

/** Tempo over one stretch of the track. For music played by people it differs from `grid.bpm`. */
export function averageBpm(grid: BeatGrid, fromBeat: number, toBeat: number): number {
  return ((toBeat - fromBeat) * 60) / (sourceAtBeat(grid, toBeat) - sourceAtBeat(grid, fromBeat));
}

/** Complete bars of music after the first downbeat. */
export function wholeBars({ grid, musicEndS }: Pick<TrackAnalysis, 'grid' | 'musicEndS'>): number {
  // The tolerance keeps a last bar that ends exactly with the music.
  return Math.max(0, Math.floor(beatAtSource(grid, musicEndS) / grid.beatsPerBar + 1e-9));
}

/** Complete bars before the beat becomes a guess, which it never does in most songs. */
export function clearBars(track: TrackAnalysis): number {
  const clear = hasClearBeat(track) ? track.cues?.clearUntilBar : undefined;
  return Math.min(wholeBars(track), clear ?? Infinity);
}

/** The last line up to a bar. */
export function lineBefore(bar: number): number {
  return Math.floor(bar / LINE_BARS) * LINE_BARS;
}

/** A cue, unless it leaves less than two phrases of music. */
export function usableCue(track: TrackAnalysis, name: 'mixInBar' | 'dropBar'): number | undefined {
  const bar = track.cues?.[name];
  return bar !== undefined && wholeBars(track) - bar >= 2 * PHRASE_BARS ? bar : undefined;
}

/** Every bar on which a song gets clearly fuller, in order. The cues of the demo were set by ear, and name only its best one. */
export function liftBarsOf({ cues }: Pick<TrackAnalysis, 'cues'>): readonly number[] {
  return cues?.liftBars ?? (cues?.dropBar === undefined ? [] : [cues.dropBar]);
}

/**
 * The moment of a song that a mix should lead to: its drop, or an earlier lift when the drop comes late. A late drop
 * still counts when nothing before it is full.
 */
export function landingBar(track: TrackAnalysis): number | undefined {
  const drop = usableCue(track, 'dropBar');
  if (drop !== undefined && drop <= LATEST_LANDING_BAR) return drop;
  const latest = Math.min(LATEST_LANDING_BAR, wholeBars(track) - 2 * PHRASE_BARS);
  const lift = track.cues?.liftBars?.findLast((bar) => bar <= latest);
  return lift ?? (track.cues?.mixInBar === drop ? drop : undefined);
}

function beatMap({ beatsS }: BeatGrid): readonly number[] | null {
  return beatsS && beatsS.length > 1 ? beatsS : null;
}
