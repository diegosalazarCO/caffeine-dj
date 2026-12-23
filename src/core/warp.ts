import { timeOfBeat, type Deck, type Segment } from './deck.ts';
import { sourceAtBeat } from './grid.ts';
import { isGentle, type BeatRatio } from './tempo.ts';
import type { BeatGrid } from './track.ts';

/** A stretch of both tracks, in beats of each one's own grid. */
export interface Overlap {
  readonly liveBeat: number;
  readonly nextBeat: number;
  /** Length in beats of the live track. */
  readonly beats: number;
  readonly beatRatio: BeatRatio;
}

/**
 * Bends the next track onto the live one beat by beat, so that the two stay together however either
 * drummer drifts. The live track keeps its own pace. After the overlap the next track holds the tempo
 * of its last bar. Returns null if any single beat needs more than the allowed stretch.
 */
export function warpOnto(
  live: Deck,
  next: BeatGrid,
  { liveBeat, nextBeat, beats, beatRatio }: Overlap,
): Segment[] | null {
  // At double time every beat of the next track is pinned, not just each second one.
  const step = 1 / Math.max(1, beatRatio);
  const pins = Array.from({ length: beats / step + 1 }, (_, i) => ({
    atS: timeOfBeat(live, liveBeat + i * step),
    sourceS: sourceAtBeat(next, nextBeat + i * step * beatRatio),
  }));

  const segments: Segment[] = [];
  for (const [i, from] of pins.entries()) {
    const to = pins[i + 1];
    // The last pin is where the overlap ends: hold the average of the bar before it.
    const rate = to ? rateBetween(from, to) : rateBetween(pins[i - next.beatsPerBar / step]!, from);
    if (!isGentle(rate)) return null;
    // Two steady tracks need a single rate, not one per beat.
    if (Math.abs(rate - (segments.at(-1)?.rate ?? 0)) > 1e-9) segments.push({ ...from, rate });
  }
  return segments;
}

function rateBetween(from: Omit<Segment, 'rate'>, to: Omit<Segment, 'rate'>): number {
  return (to.sourceS - from.sourceS) / (to.atS - from.atS);
}
