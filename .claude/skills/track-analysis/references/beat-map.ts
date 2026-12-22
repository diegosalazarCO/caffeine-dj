// Beat positions for music played by people, whose tempo wanders. Tested prototype: port it to
// src/core/analysis/ with tests. Results are in SKILL.md.

/**
 * Finds the chain of onsets that best fits a roughly steady pulse (Ellis, "Beat Tracking by Dynamic
 * Programming", 2007). `onsets` is the detrended onset curve divided by its RMS, `framesPerS` its rate.
 * Returns seconds from the start of the curve.
 */
export function trackBeats(onsets: Float64Array, framesPerS: number, bpm: number): number[] {
  const period = (framesPerS * 60) / bpm;
  const shortest = Math.round(period * 0.6);
  const longest = Math.round(period * 1.6);
  // How much a gap between beats costs when it differs from the period.
  const penalty = Array.from({ length: longest + 1 }, (_, gap) =>
    gap ? 100 * Math.log(gap / period) ** 2 : Infinity,
  );
  const score = new Float64Array(onsets.length);
  const previous = new Int32Array(onsets.length).fill(-1);
  for (let t = 0; t < onsets.length; t++) {
    let best = 0;
    for (let gap = shortest; gap <= longest && gap <= t; gap++) {
      const candidate = score[t - gap]! - penalty[gap]!;
      if (candidate > best) {
        best = candidate;
        previous[t] = t - gap;
      }
    }
    score[t] = onsets[t]! + best;
  }

  let last = onsets.length - 1;
  for (let t = Math.max(0, onsets.length - Math.round(period * 1.5)); t < onsets.length; t++)
    if (score[t]! > score[last]!) last = t;

  const beats: number[] = [];
  for (let t = last; t >= 0; t = previous[t]!) beats.push((t + peakOffset(onsets, t)) / framesPerS);
  return beats.reverse();
}

/** Where the peak really is between frames, from a parabola through three points. */
function peakOffset(curve: Float64Array, at: number): number {
  const left = curve[at - 1] ?? 0;
  const right = curve[at + 1] ?? 0;
  const bend = left - 2 * curve[at]! + right;
  return bend < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (left - right)) / bend)) : 0;
}

/**
 * Follows the drummer's tempo but not every early or late stroke: each beat moves onto a straight line
 * fitted through its neighbours. Without this the time-stretcher would chase human timing noise.
 */
export function smoothBeats(beats: readonly number[], reach = 6): number[] {
  return beats.map((_, i) => {
    let near: number[] = [];
    for (let j = Math.max(0, i - reach); j <= Math.min(beats.length - 1, i + reach); j++)
      near.push(j);
    let line = fitLine(beats, near, i, reach);
    // Fit again without beats that sit more than 30 ms off, such as fills.
    near = near.filter((j) => Math.abs(beats[j]! - (line.at + line.slope * (j - i))) < 0.03);
    if (near.length >= 4) line = fitLine(beats, near, i, reach);
    return line.at;
  });
}

function fitLine(beats: readonly number[], near: readonly number[], centre: number, reach: number) {
  let [w, wx, wy, wxx, wxy] = [0, 0, 0, 0, 0];
  for (const j of near) {
    const weight = 1 - Math.abs(j - centre) / (reach + 1);
    const x = j - centre;
    w += weight;
    wx += weight * x;
    wy += weight * beats[j]!;
    wxx += weight * x * x;
    wxy += weight * x * beats[j]!;
  }
  const slope = (w * wxy - wx * wy) / (w * wxx - wx * wx);
  return { at: (wy - slope * wx) / w, slope };
}
