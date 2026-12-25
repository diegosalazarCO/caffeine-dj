// A made-up moment of a set for tests. The app never imports this.
import type { TrackAnalysis } from '../track.ts';
import { initialState, memory, type Cruising, type NextTrack, type SetOptions } from './state.ts';

/** A song that plays alone from second 0 on, at its own tempo. */
export function cruisingOn(
  analysis: TrackAnalysis,
  { next = { status: 'loading' }, ...options }: SetOptions & { next?: NextTrack } = {},
): Cruising {
  return {
    ...memory(initialState(options)),
    ...{ phase: 'CRUISING', next, build: null, mixRequested: false, touched: null },
    live: { id: 'A', analysis, entryBar: 0, segments: [{ atS: 0, sourceS: 0, rate: 1 }] },
  };
}
