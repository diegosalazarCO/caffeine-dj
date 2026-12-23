import { keysClash } from './key.ts';
import { matchTempo, MAX_STRETCH } from './tempo.ts';
import { hasClearBeat, type TrackAnalysis } from './track.ts';

/** Tempo counts most, then key, then the jump in energy. Of two that fit, less stretch is better. */
const COST = { noOverlap: 10, fullStretch: 3, keyClash: 1, fullEnergyJump: 0.5 };
/** Two tracks this far apart in loudness are a full jump. Loudness stands in for energy. */
const ENERGY_RANGE_LU = 12;

/**
 * Orders tracks so that neighbours mix well: from each one, on to the cheapest that is left. Tracks
 * nobody has analysed yet keep their order at the end.
 */
export function orderForMixing<T extends { readonly analysis?: TrackAnalysis }>(
  tracks: readonly T[],
  from?: TrackAnalysis,
): T[] {
  const left = tracks.filter(({ analysis }) => analysis);
  const ordered: T[] = [];
  let current = from;
  while (left.length) {
    const costs = left.map(({ analysis }) => (current ? mixCost(current, analysis!) : 0));
    const [next] = left.splice(costs.indexOf(Math.min(...costs)), 1);
    ordered.push(next!);
    current = next!.analysis;
  }
  return [...ordered, ...tracks.filter(({ analysis }) => !analysis)];
}

function mixCost(live: TrackAnalysis, next: TrackAnalysis): number {
  const sameMetre = live.grid.beatsPerBar === next.grid.beatsPerBar;
  const clear = hasClearBeat(live) && hasClearBeat(next);
  const match = sameMetre && clear ? matchTempo(live.grid.bpm, next.grid.bpm) : null;
  const jump = Math.abs(live.integratedLufs - next.integratedLufs) / ENERGY_RANGE_LU;
  return (
    (match ? (COST.fullStretch * Math.abs(match.rate - 1)) / MAX_STRETCH : COST.noOverlap) +
    (keysClash(live.key, next.key) ? COST.keyClash : 0) +
    COST.fullEnergyJump * Math.min(1, jump)
  );
}
