// From rough beats to exact ones: one fixed tempo if a machine kept the time, or a map of its drummer.
import { quantile } from '../lib/stats.ts';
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
/** Music starts on its first beat as a rule, and encoders put it a hair before the file. */
const BEFORE_FILE_S = 0.005;

/** Finds the rough beats at some tempo, in seconds. */
export type BeatTracker = (bpmAt: (atS: number) => number) => number[];

/** The pulse at about some tempo, from the start of the file to `endS`. */
export function findPulse(
  attacks: Float32Array,
  track: BeatTracker,
  bpmAt: (atS: number) => number,
  endS: number,
): Pulse {
  const settled = settle(attacks, track(bpmAt));
  const fixed = fixedTempoOf(settled);
  // A hair off the tempo, beats drift through a passage without drums. Knowing it exactly, they do not.
  const again = settle(
    attacks,
    track(() => fixed.bpm),
  );
  return isSteady(fixed, again, attacks)
    ? steadyPulse(fixed, endS)
    : { beatsS: extend(settled, endS) };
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

/** The fixed tempo that the most beats agree on. */
function fixedTempoOf(beatsS: readonly number[]): FixedTempo {
  // A long stretch gives the tempo exactly, but in a song with breaks only short ones are undisturbed.
  const { beatS, beat } = [8, 16, 32, 64]
    .filter((span) => span < beatsS.length)
    .map((span) => gridThrough(beatsS, span))
    .reduce((a, b) => (b.friends > a.friends ? b : a));
  // From the middle of the song, a small error in the tempo does the least harm.
  const middle = Math.round((beatsS[beatsS.length >> 1]! - beatS) / beat);
  return snapped({ bpm: 60 / beat, beatS: beatS + middle * beat }, beatsS);
}

/** Starts from the usual length of so many beats, and from the beat that most others agree with. */
function gridThrough(beatsS: readonly number[], span: number) {
  let beat = quantile(
    beatsS.slice(span).map((atS, i) => (atS - beatsS[i]!) / span),
    0.5,
  );
  const friendsOf = (beatS: number, reachS: number) =>
    beatsS.filter((atS) => Math.abs(offGrid(atS, beatS, beat)) < reachS);
  const counts = beatsS.map((atS) => friendsOf(atS, 0.012).length);
  let beatS = beatsS[counts.indexOf(Math.max(...counts))]!;
  for (let round = 0; round < 6; round++) {
    const points = friendsOf(beatS, 0.015).map((atS) => ({
      x: Math.round((atS - beatS) / beat),
      y: offGrid(atS, beatS, beat),
      weight: 1,
    }));
    const line = fitLine(points);
    beatS += line.at0;
    beat += line.slope;
  }
  return { beat, beatS, friends: friendsOf(beatS, 0.015).length };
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

/** Whether a fixed tempo explains the whole song. */
function isSteady({ bpm, beatS }: FixedTempo, beatsS: readonly number[], attacks: Float32Array) {
  const beat = 60 / bpm;
  const clarity = beatsS.map((_, i) => {
    const near = beatsS.slice(Math.max(0, i - 4), i + 5);
    return pileUp(
      attacks,
      near,
      near.map(() => 1),
      0.02,
    ).height;
  });
  const clear = 0.3 * quantile(clarity, 0.75);
  const perStretch = Math.max(8, Math.round(15 / beat));
  const errors: number[] = [];
  for (let from = 0; from < beatsS.length; from += perStretch) {
    const offs = beatsS
      .slice(from, from + perStretch)
      .filter((_, i) => clarity[from + i]! > clear)
      // A melody can pull the beats by half a beat, which says nothing about the tempo.
      .map((atS) => Math.abs(offGrid(atS, beatS, beat / 2)));
    if (offs.length > perStretch / 3) errors.push(quantile(offs, 0.5));
  }
  const share = (test: (error: number) => boolean) => errors.filter(test).length / errors.length;
  if (share((error) => error < 0.008) === 1) return true;
  // A machine comes back to its grid exactly, whatever the tune did in between. A drummer never does.
  const drifts = share((error) => error > 0.008 && error < beat / 8);
  return share((error) => error < 0.003) >= 0.4 && drifts <= 0.2;
}

/** Seconds from the nearest beat of a grid. */
function offGrid(atS: number, beatS: number, beat: number): number {
  const beats = (atS - beatS) / beat;
  return (beats - Math.round(beats)) * beat;
}
