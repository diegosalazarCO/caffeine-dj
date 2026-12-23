const SHORTEST_MS = 1;
const SWEEP_MS = 4;
const SWEEPS_PER_S = 0.25;

/**
 * Stereo flanger: adds a copy whose delay slowly sweeps between 1 and 5 ms, a quarter turn apart in
 * the two channels. At `wet` 0 the sound passes through untouched.
 */
export class Flanger {
  private readonly shortest: number;
  private readonly sweep: number;
  private readonly phaseStep: number;
  private phase = 0;
  private frame = 0;
  /** Longer than the longest delay, and a power of two so that an index wraps with a bit mask. */
  private readonly mask: number;
  private readonly delays: Float32Array[] = [];

  constructor(sampleRate: number) {
    this.shortest = (SHORTEST_MS / 1000) * sampleRate;
    this.sweep = (SWEEP_MS / 1000) * sampleRate;
    this.phaseStep = (2 * Math.PI * SWEEPS_PER_S) / sampleRate;
    this.mask = 2 ** Math.ceil(Math.log2(this.shortest + this.sweep + 2)) - 1;
  }

  /** `wet` and `feedback` hold one value per frame, or a single one, the way an AudioParam arrives. */
  process(
    input: readonly Float32Array[],
    output: readonly Float32Array[],
    wet: Float32Array,
    feedback: Float32Array,
  ): void {
    const { shortest, sweep, mask, delays } = this;
    while (delays.length < output.length) delays.push(new Float32Array(mask + 1));
    const frames = output[0]?.length ?? 0;

    for (let i = 0; i < frames; i++) {
      const wetNow = wet[wet.length > 1 ? i : 0]!;
      const feedbackNow = feedback[feedback.length > 1 ? i : 0]!;
      for (let c = 0; c < output.length; c++) {
        const line = delays[c]!;
        const turn = (1 - Math.cos(this.phase + (c * Math.PI) / 2)) / 2;
        const readAt = this.frame - shortest - sweep * turn;
        const before = Math.floor(readAt);
        const between = readAt - before;
        const delayed = line[before & mask]! * (1 - between) + line[(before + 1) & mask]! * between;
        const dry = (input[c] ?? input[0])?.[i] ?? 0;
        line[this.frame & mask] = dry + feedbackNow * delayed;
        output[c]![i] = dry + wetNow * delayed;
      }
      this.frame++;
      this.phase = (this.phase + this.phaseStep) % (2 * Math.PI);
    }
  }
}
