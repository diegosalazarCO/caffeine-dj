/** Longest time the sound can fall behind. A brake over two beats at 30 BPM. */
const MAX_LAG_S = 2;

/**
 * Tape stop: slows the sound down like a record under a hand, pitch and all. `brake` goes from 0, full
 * speed, to 1, stopped. At 0 the sound passes through untouched, and whatever was missed is skipped.
 */
export class Brake {
  /** A power of two less one, so that an index wraps with a bit mask. */
  private readonly mask: number;
  private readonly lines: Float32Array[] = [];
  private frame = 0;
  /** Frames behind the present. */
  private lag = 0;

  constructor(sampleRate: number) {
    this.mask = 2 ** Math.ceil(Math.log2(MAX_LAG_S * sampleRate)) - 1;
  }

  /** `brake` holds one value per frame, or a single one, the way an AudioParam arrives. */
  process(
    input: readonly Float32Array[],
    output: readonly Float32Array[],
    brake: Float32Array,
  ): void {
    const { lines, mask } = this;
    while (lines.length < output.length) lines.push(new Float32Array(mask + 1));
    const frames = output[0]?.length ?? 0;

    for (let i = 0; i < frames; i++) {
      const held = brake[brake.length > 1 ? i : 0]!;
      this.lag = held === 0 ? 0 : Math.min(this.lag + held, mask - 3);
      const readAt = this.frame - this.lag;
      const before = Math.floor(readAt);
      for (let c = 0; c < output.length; c++) {
        const line = lines[c]!;
        line[this.frame & mask] = input[c]?.[i] ?? 0;
        const at = (frame: number) => line[Math.min(frame, this.frame) & mask]!;
        output[c]![i] =
          this.lag === 0
            ? line[this.frame & mask]!
            : cubic(at(before - 1), at(before), at(before + 1), at(before + 2), readAt - before);
      }
      this.frame++;
    }
  }
}

/** Catmull-Rom curve from `b` to `c`. A straight line would dull the cymbals. */
function cubic(a: number, b: number, c: number, d: number, progress: number): number {
  const curve = 2 * a - 5 * b + 4 * c - d + (3 * (b - c) + d - a) * progress;
  return b + 0.5 * progress * (c - a + progress * curve);
}
