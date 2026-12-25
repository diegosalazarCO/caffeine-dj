import { dbToGain } from '../lib/decibels.ts';

/** What the limiter of the master does. The ceiling leaves room for the waveform to rise between samples. */
export const MASTER_LIMITER = { ceilingDb: -1, lookaheadMs: 5, releaseMs: 80 } as const;

export interface LimiterOptions {
  sampleRate: number;
  ceilingDb: number;
  /** How early a peak is seen. The sound comes out this much later. */
  lookaheadMs: number;
  releaseMs: number;
}

/**
 * Brick-wall limiter. The sound is delayed, so the gain has already come down smoothly when a peak
 * arrives. All channels share one gain, which keeps the stereo image still.
 */
export class LookaheadLimiter {
  readonly delayFrames: number;
  private readonly ceiling: number;
  private readonly releaseStep: number;
  private frame = 0;

  /** Delay lines, one per channel, made when a channel first appears. */
  private readonly delays: Float32Array[] = [];

  /** Ring buffer of candidates for the lowest gain in the window, lowest first. */
  private readonly queueGains: Float64Array;
  private readonly queueFrames: Float64Array;
  private queueHead = 0;
  private queueSize = 0;

  private envelope = 1;

  /** The last `delayFrames` envelope values. Their average is the gain, so it never jumps. */
  private readonly smoothing: Float64Array;
  private smoothingSum: number;

  constructor({ sampleRate, ceilingDb, lookaheadMs, releaseMs }: LimiterOptions) {
    this.delayFrames = Math.max(1, Math.round((sampleRate * lookaheadMs) / 1000));
    this.ceiling = dbToGain(ceilingDb);
    this.releaseStep = 1 - Math.exp(-1000 / (sampleRate * releaseMs));
    this.queueGains = new Float64Array(this.delayFrames + 2);
    this.queueFrames = new Float64Array(this.delayFrames + 2);
    this.smoothing = new Float64Array(this.delayFrames).fill(1);
    this.smoothingSum = this.delayFrames;
  }

  process(input: readonly Float32Array[], output: readonly Float32Array[]): void {
    const { ceiling, delayFrames, delays } = this;
    while (delays.length < output.length) delays.push(new Float32Array(delayFrames));
    const frames = output[0]?.length ?? 0;

    for (let i = 0; i < frames; i++) {
      let peak = 0;
      for (let c = 0; c < input.length; c++) peak = Math.max(peak, Math.abs(input[c]![i]!));
      const gain = this.nextGain(peak > ceiling ? ceiling / peak : 1);

      const slot = this.frame % delayFrames;
      for (let c = 0; c < output.length; c++) {
        const delay = delays[c]!;
        // The clamp only catches rounding. The gain alone already holds the ceiling.
        output[c]![i] = Math.max(-ceiling, Math.min(ceiling, delay[slot]! * gain));
        delay[slot] = (input[c] ?? input[0])?.[i] ?? 0;
      }
      this.frame++;
    }
  }

  /** Takes the gain the newest frame needs and returns the gain for the frame now leaving the delay. */
  private nextGain(needed: number): number {
    const lowest = this.lowestInWindow(needed);
    // Down at once, up slowly.
    this.envelope =
      lowest < this.envelope ? lowest : this.envelope + (lowest - this.envelope) * this.releaseStep;

    const { smoothing, delayFrames } = this;
    const slot = this.frame % delayFrames;
    this.smoothingSum += this.envelope - smoothing[slot]!;
    smoothing[slot] = this.envelope;
    // Adding and subtracting for hours would let rounding errors pile up.
    if (slot === delayFrames - 1) this.smoothingSum = smoothing.reduce((sum, x) => sum + x, 0);
    return Math.min(1, this.smoothingSum / delayFrames);
  }

  private lowestInWindow(needed: number): number {
    const { queueGains, queueFrames, delayFrames, frame } = this;
    const capacity = queueGains.length;
    while (
      this.queueSize > 0 &&
      queueGains[(this.queueHead + this.queueSize - 1) % capacity]! >= needed
    )
      this.queueSize--;
    const tail = (this.queueHead + this.queueSize) % capacity;
    queueGains[tail] = needed;
    queueFrames[tail] = frame;
    this.queueSize++;
    if (queueFrames[this.queueHead]! < frame - delayFrames) {
      this.queueHead = (this.queueHead + 1) % capacity;
      this.queueSize--;
    }
    return queueGains[this.queueHead]!;
  }
}
