// From rough beats to exact ones: one fixed tempo if a machine kept the time, or a map of its drummer.
import { indexOfValue, valueAtIndex } from '../lib/series.ts';
import { mean, quantile } from '../lib/stats.ts';
import { pileUp } from './attacks.ts';

export interface FixedTempo {
  readonly bpm: number;
  /** Second of one of the beats. */
  readonly beatS: number;
}

export interface Pulse {
  readonly beatsS: readonly number[];
  /** Left out when the tempo wanders. */
  readonly fixed?: FixedTempo;
}

/** Beats around each beat that help to place it. */
const NEIGHBOURS = 6;
const AROUND_S = 0.035;
/** Beats before and after that tell the usual tempo. */
const PHRASE = 24;
/** Tempos to try on either side of the usual one, and how far apart. */
const SPEEDS = 300;
const SPEED_STEP = 0.00004;
/** Music starts on its first beat as a rule, and encoders put it a hair before the file. */
const BEFORE_FILE_S = 0.005;

/** Finds the rough beats at some tempo, in seconds. */
export type BeatTracker = (bpmAt: (atS: number) => number) => number[];

/** The pulse near some rough beats, from the start of the file to `endS`. */
export function findPulse(
  attacks: Float32Array,
  roughS: readonly number[],
  track: BeatTracker,
  endS: number,
): Pulse {
  // Tracked twice: a hair off the tempo, beats drift through a passage without drums.
  const beatsS = settle(attacks, track(usualTempo(settle(attacks, roughS))));
  const fixed = fixedTempoOf(beatsS);
  return keepsTime(fixed, beatsS) ? steadyPulse(fixed, endS) : { beatsS: extend(beatsS, endS) };
}

/** The tempo that most of the beats around some moment keep. A few that slipped cannot change it. */
function usualTempo(beatsS: readonly number[]): (atS: number) => number {
  const lengths = beatsS.slice(1).map((atS, i) => atS - beatsS[i]!);
  const usual = lengths.map((_, i) =>
    quantile(lengths.slice(Math.max(0, i - PHRASE), i + PHRASE + 1), 0.5),
  );
  return (atS) => 60 / valueAtIndex(usual, indexOfValue(beatsS, atS));
}

/** The pulse on the other side of every beat. */
export function offBeatsOf({ beatsS, fixed }: Pulse, attacks: Float32Array, endS: number): Pulse {
  if (fixed) return steadyPulse({ ...fixed, beatS: fixed.beatS + 30 / fixed.bpm }, endS);
  const between = beatsS.slice(1).map((atS, i) => (beatsS[i]! + atS) / 2);
  return { beatsS: extend(settle(attacks, between), endS) };
}

function steadyPulse(fixed: FixedTempo, endS: number): Pulse {
  const beat = 60 / fixed.bpm;
  const first = Math.ceil((-BEFORE_FILE_S - fixed.beatS) / beat);
  const count = Math.floor((endS - fixed.beatS) / beat + 0.05) - first + 1;
  const beatsS = Array.from({ length: count }, (_, i) => fixed.beatS + (first + i) * beat);
  return { beatsS, fixed };
}

/** Carries the pulse on to both ends of the music. */
function extend(beatsS: readonly number[], endS: number): number[] {
  const out = beatsS.filter((atS) => atS <= endS);
  const reach = Math.min(8, out.length - 1);
  const [first, last] = [out[0]!, out.at(-1)!];
  const head = (out[reach]! - first) / reach;
  const tail = (last - out[out.length - 1 - reach]!) / reach;
  for (let atS = first - head; atS > -BEFORE_FILE_S; atS -= head) out.unshift(atS);
  for (let atS = last + tail; atS <= endS; atS += tail) out.push(atS);
  return out;
}

/** Moves every beat onto the attacks around it and its neighbours, and then onto a smooth line. */
function settle(attacks: Float32Array, roughS: readonly number[]): number[] {
  let beatsS = smooth(roughS);
  for (let round = 0; round < 2; round++) {
    beatsS = smooth(
      beatsS.map((atS, i) => {
        const from = Math.max(0, i - NEIGHBOURS);
        const near = beatsS.slice(from, i + NEIGHBOURS + 1);
        const weights = near.map((_, k) => nearness(from + k - i));
        return atS + pileUp(attacks, near, weights, AROUND_S).offsetS;
      }),
    );
  }
  return beatsS;
}

/**
 * Follows the drummer's tempo but not every early or late stroke: each beat moves onto a straight line
 * through its neighbours. Without this the time-stretcher would chase human timing noise.
 */
function smooth(beatsS: readonly number[]): number[] {
  return beatsS.map((_, i) => {
    const from = Math.max(0, i - NEIGHBOURS);
    let near = beatsS
      .slice(from, i + NEIGHBOURS + 1)
      .map((y, k) => ({ x: from + k - i, y, weight: nearness(from + k - i) }));
    const line = fitLine(near);
    // Again without beats that are far off, such as fills.
    near = near.filter(({ x, y }) => Math.abs(y - line.at0 - line.slope * x) < 0.03);
    return near.length >= 4 ? fitLine(near).at0 : line.at0;
  });
}

function nearness(steps: number): number {
  return 1 - Math.abs(steps) / (NEIGHBOURS + 1);
}

interface Point {
  readonly x: number;
  readonly y: number;
  readonly weight: number;
}

function fitLine(points: readonly Point[]): { at0: number; slope: number } {
  let [w, wx, wy, wxx, wxy] = [0, 0, 0, 0, 0];
  for (const { x, y, weight } of points) {
    w += weight;
    wx += weight * x;
    wy += weight * y;
    wxx += weight * x * x;
    wxy += weight * x * y;
  }
  const slope = (w * wxy - wx * wy) / (w * wxx - wx * wx || 1);
  return { at0: (wy - slope * wx) / (w || 1), slope };
}

/** How far eight beats get from the usual tempo around them, at the worst place. In beats. */
export function longestSlide(beatsS: readonly number[]): number {
  const bpmAt = usualTempo(beatsS);
  const slides = beatsS.slice(8).map((atS, i) => {
    const beats = ((atS - beatsS[i]!) * bpmAt(beatsS[i + 4]!)) / 60;
    return Math.abs(beats - 8);
  });
  return Math.max(0, ...slides);
}

/** The fixed tempo that the most beats agree on. */
function fixedTempoOf(beatsS: readonly number[]): FixedTempo {
  let { beat, beatS } = commonClock(beatsS);
  // From the middle of the song, a small error in the tempo does the least harm.
  beatS += Math.round((beatsS[beatsS.length >> 1]! - beatS) / beat) * beat;
  for (const reachS of [0.04, 0.03, 0.02, 0.015, 0.015, 0.015]) {
    const points = beatsS.map((atS) => ({
      x: Math.round((atS - beatS) / beat),
      y: offGrid(atS, beatS, beat),
      weight: 1,
    }));
    const line = fitLine(points.filter(({ y }) => Math.abs(y) < reachS));
    beatS += line.at0;
    beat += line.slope;
  }
  return snapped({ bpm: 60 / beat, beatS }, beatsS);
}

/**
 * On a clock whose hand turns once in half a beat, all beats point the same way, but only at the right
 * tempo. Half a beat, because some beats may have slipped by as much.
 */
function commonClock(beatsS: readonly number[]): { beat: number; beatS: number } {
  const usual = quantile(
    beatsS.slice(8).map((atS, i) => (atS - beatsS[i]!) / 8),
    0.5,
  );
  const clocks = Array.from({ length: 2 * SPEEDS + 1 }, (_, i) => {
    const beat = usual * (1 + (i - SPEEDS) * SPEED_STEP);
    const turn = (4 * Math.PI) / beat;
    const x = mean(beatsS.map((atS) => Math.cos(turn * atS)));
    const y = mean(beatsS.map((atS) => Math.sin(turn * atS)));
    return { beat, beatS: Math.atan2(y, x) / turn, agreement: Math.hypot(x, y) };
  });
  const { beat, beatS } = clocks.reduce((a, b) => (b.agreement > a.agreement ? b : a));
  const onBeat = beatsS.filter((atS) => Math.abs(offGrid(atS, beatS, beat)) < beat / 4);
  return { beat, beatS: onBeat.length < beatsS.length / 2 ? beatS + beat / 2 : beatS };
}

/** Music made on a computer has a whole number of beats per minute, unless that fits clearly worse. */
function snapped(fixed: FixedTempo, beatsS: readonly number[]): FixedTempo {
  const bpm = Math.round(fixed.bpm);
  if (Math.abs(bpm - fixed.bpm) > 0.06) return fixed;
  const offs = beatsS.map((atS) => offGrid(atS, fixed.beatS, 60 / bpm));
  const beatS =
    fixed.beatS +
    quantile(
      offs.filter((off) => Math.abs(off) < 0.05),
      0.5,
    );
  const error = (grid: FixedTempo) =>
    quantile(
      beatsS.map((atS) => Math.abs(offGrid(atS, grid.beatS, 60 / grid.bpm))),
      0.75,
    );
  const whole = { bpm, beatS };
  return error(whole) < error(fixed) + 0.002 ? whole : fixed;
}

/**
 * Whether the beats stay around a fixed tempo. A drummer plays around a click, and what listeners follow
 * is the click. A melody can pull the beats by half a beat, which says nothing about the tempo.
 */
function keepsTime({ bpm, beatS }: FixedTempo, beatsS: readonly number[]): boolean {
  const errors: number[] = [];
  for (let from = 0; from === 0 || from + 8 < beatsS.length; from += 16) {
    const offs = beatsS.slice(from, from + 16).map((atS) => offGrid(atS, beatS, 30 / bpm));
    errors.push(quantile(offs.map(Math.abs), 0.5));
  }
  // A machine comes back to its grid exactly, whatever the tune did in between. A drummer never does.
  return quantile(errors, 0.8) < 0.025 || quantile(errors, 0.4) < 0.003;
}

/** Seconds from the nearest beat of a grid. */
function offGrid(atS: number, beatS: number, beat: number): number {
  const beats = (atS - beatS) / beat;
  return (beats - Math.round(beats)) * beat;
}
