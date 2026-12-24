import { genreOf, type Genre } from './genre.ts';
import type { BeatGrid, TrackAnalysis } from './track.ts';

/** What it takes to choose a track, show it and put it in order. Kept small: a phone gets thousands. */
export interface TrackProfile extends Pick<
  TrackAnalysis,
  'musicEndS' | 'key' | 'integratedLufs' | 'sound'
> {
  readonly grid: Omit<BeatGrid, 'beatsS' | 'byMachine'>;
  /** Worked out here, because it takes the beat map. Left out while nobody knows what the song sounds like. */
  readonly genre?: Genre;
}

export function profileOf(analysis: TrackAnalysis): TrackProfile {
  const { musicEndS, integratedLufs, key, sound } = analysis;
  const { beatsS: _, byMachine: __, ...grid } = analysis.grid;
  const genre = genreOf(analysis);
  return {
    ...{ musicEndS, integratedLufs, grid },
    ...(key && { key }),
    ...(sound && { sound }),
    ...(genre && { genre }),
  };
}
