// How fast the pulse is, and how that changes during the song.
import { autocorrelation } from '../lib/signal.ts';
import { mean } from '../lib/stats.ts';
import { FRAMES_PER_S } from './hearing.ts';

const SLOWEST = 55;
const FASTEST = 220;
/** From one candidate tempo to the next. */
const STEP = 1.01;
const TEMPOS = Array.from(
  { length: Math.floor(Math.log(FASTEST / SLOWEST) / Math.log(STEP)) + 1 },
  (_, i) => SLOWEST * STEP ** i,
);
/** People tap near this tempo, and ever less an octave or more away. */
const USUAL_BPM = 122;
const OCTAVES_WIDE = 1.3;
const USUAL = TEMPOS.map((bpm) =>
  Math.exp(-0.5 * (Math.log2(bpm / USUAL_BPM) / OCTAVES_WIDE) ** 2),
);

/** The tempo is judged in stretches this long, one every few seconds. */
const STRETCH_S = 12;
const EVERY_S = 4;
/** What a new tempo has to gain over all later stretches: at once, or per step of a gradual change. */
const PRICE_OF_JUMP = 2;
const PRICE_OF_STEP = 0.08;

/** Trackers mistake a pulse for these, and unlike half or double it cannot be mixed. */
const MISTAKES = [2 / 3, 3 / 4, 4 / 3, 3 / 2];

export interface TempoCurve {
  bpmAt(atS: number): number;
  /** How well the song repeats at this tempo, 0 to 1. */
  readonly support: number;
  /** The same, less for tempos that people seldom tap. */
  readonly appeal: number;
}

/** The most likely tempo throughout the song, and the ones it could be mistaken for. */
export function tempoCurves(onsets: Float64Array): TempoCurve[] {
  const stretches = strengths(onsets);
  if (stretches.length === 0) return [];
  const path = bestPath(stretches);
  return [1, ...MISTAKES].map((ratio) => {
    const shift = Math.round(Math.log(ratio) / Math.log(STEP));
    // The path is only as exact as its steps, and so is the shift.
    const found = stretches.map((strength, i) =>
      [-1, 0, 1]
        .map((near) => path[i]! + shift + near)
        .reduce((a, b) => ((strength[b] ?? 0) > (strength[a] ?? 0) ? b : a)),
    );
    return {
      support: mean(stretches.map((strength, i) => strength[found[i]!] ?? 0)),
      appeal: mean(stretches.map((s, i) => (s[found[i]!] ?? 0) * (USUAL[found[i]!] ?? 0))),
      bpmAt: (atS) => {
        const at = Math.min(Math.max(0, (atS - STRETCH_S / 2) / EVERY_S), path.length - 1);
        const before = TEMPOS[path[Math.floor(at)]!]!;
        const after = TEMPOS[path[Math.ceil(at)]!]!;
        return ratio * (before + (at % 1) * (after - before));
      },
    };
  });
}

/** For every stretch and tempo: how well the onsets repeat after one, two and four beats. */
function strengths(onsets: Float64Array): Float64Array[] {
  const length = Math.min(onsets.length, Math.round(STRETCH_S * FRAMES_PER_S));
  const every = Math.round(EVERY_S * FRAMES_PER_S);
  const longest = Math.ceil((4 * 60 * FRAMES_PER_S) / SLOWEST) + 5;
  if (length <= longest) return [];
  const out: Float64Array[] = [];
  for (let from = 0; from + length <= onsets.length; from += every) {
    const repeats = autocorrelation(onsets.subarray(from, from + length), longest);
    out.push(
      Float64Array.from(TEMPOS, (bpm) =>
        mean([1, 2, 4].map((beats) => highestNear(repeats, (beats * 60 * FRAMES_PER_S) / bpm))),
      ),
    );
  }
  return out;
}

/** Looks around as far as the next candidate tempo. */
function highestNear(repeats: Float64Array, lag: number): number {
  const reach = (STEP - 1) * lag + 0.5;
  return Math.max(...repeats.subarray(Math.ceil(lag - reach), Math.floor(lag + reach) + 1));
}

/**
 * One tempo per stretch. Each prefers its own, but a change has to pay for itself, so a passage without
 * a beat takes the tempo of the music around it (Viterbi's algorithm).
 */
function bestPath(stretches: readonly Float64Array[]): number[] {
  const reach = Math.floor(PRICE_OF_JUMP / PRICE_OF_STEP);
  let totals = new Float64Array(TEMPOS.length);
  const cameFrom: Int16Array[] = [];
  for (const strength of stretches) {
    const best = highest(totals);
    const next = new Float64Array(TEMPOS.length);
    const from = new Int16Array(TEMPOS.length);
    for (let i = 0; i < TEMPOS.length; i++) {
      let total = totals[best]! - PRICE_OF_JUMP;
      from[i] = best;
      for (let j = Math.max(0, i - reach); j <= Math.min(TEMPOS.length - 1, i + reach); j++) {
        const candidate = totals[j]! - PRICE_OF_STEP * Math.abs(i - j);
        if (candidate <= total) continue;
        total = candidate;
        from[i] = j;
      }
      next[i] = total + strength[i]! * USUAL[i]!;
    }
    totals = next;
    cameFrom.push(from);
  }
  const path = [highest(totals)];
  for (const from of cameFrom.slice(1).reverse()) path.push(from[path.at(-1)!]!);
  return path.reverse();
}

function highest(values: Float64Array): number {
  return values.reduce((best, value, i) => (value > values[best]! ? i : best), 0);
}
