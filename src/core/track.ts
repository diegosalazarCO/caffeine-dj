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
  readonly sound?: Sound;
}

/** What it takes to choose a track, show it and put it in order. Kept small: a phone gets thousands. */
export interface TrackProfile extends Pick<
  TrackAnalysis,
  'musicEndS' | 'key' | 'integratedLufs' | 'sound'
> {
  readonly grid: Omit<BeatGrid, 'beatsS'>;
}

/** What a song is like, from 0 to 1. `mood.ts` makes moods of it. */
export interface Sound {
  /** Measured: from a lullaby to a wall of sound. */
  readonly energy: number;
  /** From sad to happy. */
  readonly glad: number;
  /** Made by machines rather than on a guitar. */
  readonly electronic: number;
  /** From a catchy pop song to a trance. */
  readonly hypnotic: number;
  /** Metal, hard rock and punk. */
  readonly heavy: number;
  /** Soft and easy to listen to. */
  readonly mellow: number;
  /** Soul, R&B and jazz rather than rock. */
  readonly soulful: number;
  /** Independent bands and singers. */
  readonly indie: number;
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
  /** Every downbeat on which the song gets clearly fuller, as at a chorus. In order. */
  readonly liftBars?: readonly number[];
  /** Where to leave in a long blend. */
  readonly mixOutBar?: number;
  /** The last line before the song only fades away. A short mix, or our own band, can have it all until here. */
  readonly outroBar?: number;
  /** From here to the end nobody can be sure of the beat. Left out when it is clear to the end. */
  readonly clearUntilBar?: number;
}

export function profileOf({
  musicEndS,
  integratedLufs,
  key,
  sound,
  grid,
}: TrackAnalysis): TrackProfile {
  const { beatsS: _, ...shortGrid } = grid;
  return {
    ...{ musicEndS, integratedLufs, grid: shortGrid },
    ...(key && { key }),
    ...(sound && { sound }),
  };
}

export const MIN_CONFIDENCE = 0.5;

export function hasClearBeat({ grid }: Pick<TrackProfile, 'grid'>): boolean {
  return grid.confidence >= MIN_CONFIDENCE;
}
