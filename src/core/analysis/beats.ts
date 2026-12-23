// Roughly where the beats are, within a frame.
import { FRAMES_PER_S, secondsAt } from './hearing.ts';

/** How much a beat may be early or late to meet an onset. High, so that a solo cannot pull the pulse. */
const STRICTNESS = 2000;

/**
 * Finds the chain of onsets that best fits a pulse whose tempo is known (Ellis, "Beat Tracking by
 * Dynamic Programming", 2007). Returns seconds.
 */
export function trackBeats(onsets: Float64Array, bpmAt: (atS: number) => number): number[] {
  const count = onsets.length;
  const totals = new Float64Array(count);
  const previous = new Int32Array(count).fill(-1);
  const framesPerBeat = (frame: number) => (60 * FRAMES_PER_S) / bpmAt(secondsAt(frame));
  for (let frame = 0; frame < count; frame++) {
    const usual = framesPerBeat(frame);
    let best = 0;
    for (let gap = Math.round(0.75 * usual); gap <= Math.min(frame, 1.33 * usual); gap++) {
      const off = Math.log(gap / usual);
      const total = totals[frame - gap]! - STRICTNESS * off * off;
      if (total <= best) continue;
      best = total;
      previous[frame] = frame - gap;
    }
    totals[frame] = onsets[frame]! + best;
  }
  // The last beat is one of the last beat and a half.
  let frame = count - 1;
  for (let i = Math.max(0, Math.round(count - 1.5 * framesPerBeat(count - 1))); i < count; i++)
    if (totals[i]! > totals[frame]!) frame = i;
  const beats: number[] = [];
  for (; frame >= 0; frame = previous[frame]!) beats.push(secondsAt(frame));
  return beats.reverse();
}
