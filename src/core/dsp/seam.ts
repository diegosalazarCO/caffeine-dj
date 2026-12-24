/**
 * Closes a loop that goes round from `toFrame` to `fromFrame`. A codec writes the end of the loop and what comes before
 * its beginning a little differently, though they are the same music, so going round would be a small jump. The last
 * `frames` before the end become what comes before the beginning. Where both are the same nothing changes.
 */
export function closeSeam(
  samples: Float32Array,
  fromFrame: number,
  toFrame: number,
  frames: number,
): void {
  const length = Math.min(frames, fromFrame);
  for (let i = 1; i <= length; i++) {
    const at = toFrame - length + i - 1;
    const here = samples[at]!;
    samples[at] = here + ((samples[fromFrame - length + i - 1]! - here) * i) / length;
  }
}
