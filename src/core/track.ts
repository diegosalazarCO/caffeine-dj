/** What the analyser finds out about a track. Times are seconds in the file. */
export interface TrackAnalysis {
  /** Raised when the analyser changes, so that cached results are thrown away. */
  readonly version: number;
  /** Where the music ends, before any silence at the end of the file. */
  readonly musicEndS: number;
  readonly grid: BeatGrid;
  readonly key?: MusicalKey;
  readonly integratedLufs: number;
  readonly samplePeakDb: number;
  readonly cues?: Cues;
}

/** What it takes to show a track and put it in order. Everything but the beat map, which is long. */
export interface TrackProfile extends Pick<TrackAnalysis, 'musicEndS' | 'key' | 'integratedLufs'> {
  readonly grid: Omit<BeatGrid, 'beatsS'>;
}

export interface BeatGrid {
  /** Never rounded. For a track with a beat map, the average. */
  readonly bpm: number;
  readonly firstDownbeatS: number;
  /** 0 to 1. Below MIN_CONFIDENCE no beat is matched to this track. */
  readonly confidence: number;
  /**
   * The beat map: one time per beat, for music whose tempo wanders. The first entry is the first
   * downbeat, so the entry at index `n` is beat `n`. Smooth it first: it has to follow the tempo and
   * not each early or late stroke, which could need more stretch than a mix allows. Leave it out when
   * the tempo is steady.
   */
  readonly beatsS?: readonly number[];
  readonly beatsPerBar: BeatsPerBar;
  readonly feel: Feel;
}

/** 6/8 is counted in dotted beats, four to a bar, and marked as a triplet feel. */
export type BeatsPerBar = 3 | 4;
export type Feel = 'straight' | 'triplet';

export interface MusicalKey {
  /** Position on the Camelot wheel, such as `8A`. */
  readonly camelot: string;
  /** 0 to 1. */
  readonly confidence: number;
}

/** Bars counted from the first downbeat. */
export interface Cues {
  /** Where to come in for a long blend. */
  readonly mixInBar?: number;
  /** The most exciting downbeat. */
  readonly dropBar?: number;
  /** Where to leave. */
  readonly mixOutBar?: number;
}

export function profileOf({ musicEndS, integratedLufs, key, grid }: TrackAnalysis): TrackProfile {
  const { beatsS: _, ...steadyGrid } = grid;
  return { musicEndS, integratedLufs, ...(key && { key }), grid: steadyGrid };
}

export const MIN_CONFIDENCE = 0.5;

export function hasClearBeat({ grid }: Pick<TrackProfile, 'grid'>): boolean {
  return grid.confidence >= MIN_CONFIDENCE;
}
