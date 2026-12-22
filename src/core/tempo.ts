/** Widest pitch-locked stretch the PRD allows on Deck B (section 2.3). */
export const MAX_STRETCH = 0.1;

export interface TempoMatch {
  /** Playback rate for Deck B, where 1 is its native speed. */
  rate: number;
  /** Deck B beats heard per Deck A beat: 0.5, 1 or 2. */
  beatRatio: 0.5 | 1 | 2;
}

/**
 * Finds the gentlest way to lock Deck B to Deck A, trying normal, half and double time.
 * Returns null when every option needs more than MAX_STRETCH, so the caller has to pick a
 * transition that does not overlap the beats.
 */
export function matchTempo(deckABpm: number, deckBBpm: number): TempoMatch | null {
  const options = ([1, 0.5, 2] as const).map((beatRatio) => ({
    beatRatio,
    rate: (deckABpm * beatRatio) / deckBBpm,
  }));
  const best = options.reduce((a, b) => (Math.abs(b.rate - 1) < Math.abs(a.rate - 1) ? b : a));
  // Rounded so that exactly 10% passes despite floating point.
  return Number(Math.abs(best.rate - 1).toFixed(9)) <= MAX_STRETCH ? best : null;
}
