export interface BeatGrid {
  readonly bpm: number;
  readonly firstDownbeat: number;
  readonly confidence: number;
}
export interface Cues {
  readonly mixInBar?: number;
  readonly dropBar?: number;
  readonly mixOutBar?: number;
}
export interface TrackAnalysis {
  readonly musicEnd: number;
  readonly grid: BeatGrid;
  readonly cues?: Cues;
}
/** Deck clock: source second `src` is heard at context second `ctx`, moving `rate` source-seconds per context-second. */
export interface DeckClock {
  readonly ctx: number;
  readonly src: number;
  readonly rate: number;
}

export const BEATS_PER_BAR = 4,
  PHRASE_BARS = 8,
  MANUAL_BARS = 4,
  MIN_CONFIDENCE = 0.5;
export const RATE_MIN = 0.9,
  RATE_MAX = 1.1,
  LEAD_SEC = 0.5,
  GLIDE_PER_BAR = 0.005,
  GLIDE_HOLD_BARS = 4;

export const srcOfBeat = (g: BeatGrid, beat: number) => g.firstDownbeat + (beat * 60) / g.bpm;
export const beatOfSrc = (g: BeatGrid, src: number) => ((src - g.firstDownbeat) * g.bpm) / 60;
export const srcAt = (c: DeckClock, t: number) => c.src + (t - c.ctx) * c.rate;
export const ctxAt = (c: DeckClock, src: number) => c.ctx + (src - c.src) / c.rate;
export const liveBpm = (g: BeatGrid, c: DeckClock) => g.bpm * c.rate;
export const wholeBars = (a: TrackAnalysis) =>
  Math.max(0, Math.floor(beatOfSrc(a.grid, a.musicEnd) / BEATS_PER_BAR + 1e-9));

/** First multiple of `everyBars` (counted from the first downbeat) heard at or after `notBefore`. */
export function nextBoundary(g: BeatGrid, c: DeckClock, notBefore: number, everyBars: number) {
  const q = everyBars * BEATS_PER_BAR;
  const beat = Math.max(0, Math.ceil(beatOfSrc(g, srcAt(c, notBefore)) / q - 1e-6) * q);
  return { beat, bar: beat / BEATS_PER_BAR, time: ctxAt(c, srcOfBeat(g, beat)) };
}

export type Match =
  | { readonly ok: true; readonly k: 0.5 | 1 | 2; readonly rate: number }
  | { readonly ok: false; readonly bestRate: number };
/** k = number of B beats per master beat. */
export function matchTempo(masterBpm: number, bpmB: number): Match {
  let best: { k: 0.5 | 1 | 2; rate: number } = { k: 1, rate: masterBpm / bpmB };
  for (const k of [0.5, 2] as const) {
    const rate = (masterBpm * k) / bpmB;
    if (Math.abs(Math.log(rate)) < Math.abs(Math.log(best.rate)) - 1e-12) best = { k, rate };
  }
  return best.rate >= RATE_MIN && best.rate <= RATE_MAX
    ? { ok: true, ...best }
    : { ok: false, bestRate: best.rate };
}
/** One glide step, applied at a downbeat of the live deck: at most 0.5 % towards native speed. */
export const glideStep = (rate: number) => {
  const s = Math.log(1 + GLIDE_PER_BAR),
    l = Math.log(rate);
  return Math.abs(l) <= s ? 1 : Math.exp(l - Math.sign(l) * s);
};
