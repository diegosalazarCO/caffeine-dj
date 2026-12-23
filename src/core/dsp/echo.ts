/**
 * Only the repeats of an echo: the sound comes back after `everyS` seconds, and `feedback` of it again
 * and again. A loop of Web Audio nodes cannot do this in time: Chromium adds 128 samples per round.
 */
export class Echo {
  private readonly sampleRate: number;
  private readonly longest: number;
  private frame = 0;
  /** A power of two, so that an index wraps with a bit mask. */
  private readonly mask: number;
  private readonly lines: Float32Array[] = [];

  constructor(sampleRate: number, longestS: number) {
    this.sampleRate = sampleRate;
    this.longest = longestS * sampleRate;
    this.mask = 2 ** Math.ceil(Math.log2(this.longest + 2)) - 1;
  }

  /** `everyS` and `feedback` hold one value per frame, or a single one, the way an AudioParam arrives. */
  process(
    input: readonly Float32Array[],
    output: readonly Float32Array[],
    everyS: Float32Array,
    feedback: Float32Array,
  ): void {
    const { lines, mask } = this;
    while (lines.length < output.length) lines.push(new Float32Array(mask + 1));
    const frames = output[0]?.length ?? 0;
    for (let i = 0; i < frames; i++, this.frame++) {
      const delay = everyS[everyS.length > 1 ? i : 0]! * this.sampleRate;
      const readAt = this.frame - Math.min(this.longest, Math.max(1, delay));
      const before = Math.floor(readAt);
      const between = readAt - before;
      const again = feedback[feedback.length > 1 ? i : 0]!;
      for (let c = 0; c < output.length; c++) {
        const line = lines[c]!;
        const repeat = line[before & mask]! * (1 - between) + line[(before + 1) & mask]! * between;
        line[this.frame & mask] = (input[c]?.[i] ?? 0) + again * repeat;
        output[c]![i] = repeat;
      }
    }
  }
}
