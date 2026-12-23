/** Power spectra of real signals. Everything that depends only on the size is worked out once. */
export class PowerSpectrum {
  /** Bins from 0 Hz up to, but without, half the sample rate. */
  readonly bins: number;
  private readonly window: Float64Array;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly reversed: Uint16Array;
  private readonly re: Float64Array;
  private readonly im: Float64Array;

  /** `size` samples at a time, a power of two, under a Hann window. */
  constructor(size: number) {
    const half = size / 2;
    this.bins = half;
    this.window = Float64Array.from(
      { length: size },
      (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size),
    );
    this.cos = Float64Array.from({ length: half }, (_, i) => Math.cos((2 * Math.PI * i) / size));
    this.sin = Float64Array.from({ length: half }, (_, i) => -Math.sin((2 * Math.PI * i) / size));
    this.reversed = new Uint16Array(half);
    for (let i = 0; i < half; i++)
      this.reversed[i] = (this.reversed[i >> 1]! >> 1) | (i & 1 ? half >> 1 : 0);
    this.re = new Float64Array(half);
    this.im = new Float64Array(half);
  }

  /** Writes the power in every bin to `out`. Samples outside the signal count as silence. */
  read(samples: Float32Array, from: number, out: Float64Array): void {
    const { bins, window, reversed, cos, sin, re, im } = this;
    // Even samples as the real part and odd ones as the imaginary part: half the work.
    for (let i = 0; i < bins; i++) {
      const to = reversed[i]!;
      re[to] = (samples[from + 2 * i] ?? 0) * window[2 * i]!;
      im[to] = (samples[from + 2 * i + 1] ?? 0) * window[2 * i + 1]!;
    }
    this.transform();
    out[0] = (re[0]! + im[0]!) ** 2;
    for (let k = 1, mirror = bins - 1; k < bins; k++, mirror--) {
      const evenRe = re[k]! + re[mirror]!;
      const evenIm = im[k]! - im[mirror]!;
      const oddRe = im[k]! + im[mirror]!;
      const oddIm = re[mirror]! - re[k]!;
      const x = evenRe + oddRe * cos[k]! - oddIm * sin[k]!;
      const y = evenIm + oddRe * sin[k]! + oddIm * cos[k]!;
      out[k] = (x * x + y * y) / 4;
    }
  }

  private transform(): void {
    const { bins, cos, sin, re, im } = this;
    for (let half = 1; half < bins; half <<= 1) {
      const step = bins / half; // in the table, which is for twice as many samples
      for (let start = 0; start < bins; start += 2 * half) {
        for (let k = 0, turn = 0; k < half; k++, turn += step) {
          const a = start + k;
          const b = a + half;
          const c = cos[turn]!;
          const s = sin[turn]!;
          const x = re[b]! * c - im[b]! * s;
          const y = re[b]! * s + im[b]! * c;
          re[b] = re[a]! - x;
          im[b] = im[a]! - y;
          re[a] = re[a]! + x;
          im[a] = im[a]! + y;
        }
      }
    }
  }
}
