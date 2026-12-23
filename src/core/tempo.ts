/** Widest pitch-locked stretch the PRD allows on the next track (section 2.3). */
export const MAX_STRETCH = 0.1;
/** Largest tempo change per bar while a track returns to its own speed. */
export const GLIDE_PER_BAR = 0.005;

/** Beats of the next track heard per beat of the live one. */
export type BeatRatio = 0.5 | 1 | 2;

export interface TempoMatch {
  /** Playback rate for the next track, where 1 is its native speed. */
  rate: number;
  beatRatio: BeatRatio;
}

/**
 * Finds the gentlest way to lock the next track to the live one, trying normal, half and double time.
 * Returns null when every option needs more than MAX_STRETCH, so the caller has to pick a
 * transition that does not overlap the beats.
 */
export function matchTempo(liveBpm: number, nextBpm: number): TempoMatch | null {
  const options = ([1, 0.5, 2] as const).map((beatRatio) => ({
    beatRatio,
    rate: (liveBpm * beatRatio) / nextBpm,
  }));
  const best = options.reduce((a, b) => (Math.abs(b.rate - 1) < Math.abs(a.rate - 1) ? b : a));
  return isGentle(best.rate) ? best : null;
}

/** Whether a playback rate stays within MAX_STRETCH. */
export function isGentle(rate: number): boolean {
  // Rounded so that exactly 10% passes despite floating point.
  return Number(Math.abs(rate - 1).toFixed(9)) <= MAX_STRETCH;
}

/** The rate one bar later on the way home to 1. */
export function glideHome(rate: number): number {
  if (rate > 1) return Math.max(1, rate / (1 + GLIDE_PER_BAR));
  return Math.min(1, rate * (1 + GLIDE_PER_BAR));
}
