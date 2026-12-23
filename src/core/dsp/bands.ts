import { dbToPower } from '../lib/decibels.ts';

/** How finely the interface sees the sound. Each band is as wide to the ear as the others. */
export const BANDS = 32;
const [LOWEST_HZ, HIGHEST_HZ] = [35, 16_000];

/** Where a band begins, and the one before it ends. */
export const bandEdgeHz = (band: number): number =>
  LOWEST_HZ * (HIGHEST_HZ / LOWEST_HZ) ** (band / BANDS);

/** The power of a full-scale tone in all bins that it touches, under the Blackman window of a browser. */
const FULL_TONE = 0.0762;

/** Puts the bins of a spectrum together into bands. */
export class Bands {
  /** For each band its first bin, and how much of that bin and of the ones after it lies in the band. */
  private readonly shares: readonly { readonly first: number; readonly of: readonly number[] }[];

  /** `bins` go evenly from 0 Hz up to half the sample rate. */
  constructor(bins: number, sampleRate: number) {
    const inBins = (hz: number) => Math.min(bins - 0.5, (hz * 2 * bins) / sampleRate);
    this.shares = Array.from({ length: BANDS }, (_, band) => {
      const [from, to] = [inBins(bandEdgeHz(band)), inBins(bandEdgeHz(band + 1))];
      const first = Math.min(bins - 1, Math.round(from));
      const last = Math.min(bins - 1, Math.round(to));
      const of = Array.from({ length: last - first + 1 }, (_, i) => {
        const bin = first + i;
        return Math.max(0, Math.min(to, bin + 0.5) - Math.max(from, bin - 0.5));
      });
      return { first, of };
    });
  }

  /** Writes the power in every band to `out`: 1 for a full-scale tone. `binsDb` is what an AnalyserNode says. */
  read(binsDb: Float32Array, out: Float32Array): void {
    this.shares.forEach(({ first, of }, band) => {
      let power = 0;
      // Silence is minus infinity, and no power.
      for (let i = 0; i < of.length; i++) power += of[i]! * dbToPower(binsDb[first + i]!);
      out[band] = power / FULL_TONE;
    });
  }
}
