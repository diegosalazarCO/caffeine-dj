// The picture of a sound that musicnn looks at: how loud each of 96 bands is, 62 times a second. It has to be made
// exactly like the ones it was trained with, which librosa drew: https://librosa.org.
import { PowerSpectrum } from '../../lib/fft.ts';

export const EARS_RATE = 16_000;
export const FRAMES = 187; // 3 seconds
export const BANDS = 96;
const WINDOW = 512;
const HOP = 256;

/** How many samples one picture is made from. */
export const PICTURE_SAMPLES = (FRAMES - 1) * HOP + WINDOW;

/** A share of one bin of the spectrum that counts towards a band. */
interface Share {
  readonly bin: number;
  readonly band: number;
  readonly weight: number;
}

/** The result draws PICTURE_SAMPLES samples at EARS_RATE as FRAMES rows of BANDS numbers. */
export function pictureMaker(): (samples: Float32Array) => Float64Array {
  const spectrum = new PowerSpectrum(WINDOW);
  const power = new Float64Array(spectrum.bins);
  const shares = bandShares(spectrum.bins);
  return (samples) => {
    const picture = new Float64Array(FRAMES * BANDS);
    for (let frame = 0; frame < FRAMES; frame++) {
      spectrum.read(samples, frame * HOP, power);
      for (const { bin, band, weight } of shares)
        picture[frame * BANDS + band]! += power[bin]! * weight;
    }
    return picture.map((loudness) => Math.log10(10_000 * loudness + 1));
  };
}

/**
 * The bands are triangles in even steps on the mel scale. Each reaches to the middles of its neighbours, so that a
 * bin counts towards two of them, and has the same area, so that wide bands are not louder.
 */
function bandShares(bins: number): Share[] {
  const step = toMel(EARS_RATE / 2) / (BANDS + 1);
  const edges = Array.from({ length: BANDS + 2 }, (_, i) => toHz(i * step));
  const shares: Share[] = [];
  for (let band = 0; band < BANDS; band++) {
    const [from, middle, to] = [edges[band]!, edges[band + 1]!, edges[band + 2]!];
    for (let bin = 0; bin < bins; bin++) {
      const hz = (bin * EARS_RATE) / WINDOW;
      const height = Math.min((hz - from) / (middle - from), (to - hz) / (to - middle));
      if (height > 0) shares.push({ bin, band, weight: (2 * height) / (to - from) });
    }
  }
  return shares;
}

// Slaney's version of the mel scale: even steps in Hz up to 1000 Hz, and even ratios from there.
const HZ_PER_MEL = 200 / 3;
const MEL_AT_1000_HZ = 15;
const MELS_PER_OCTAVE = 27 / Math.log2(6.4);

function toMel(hz: number): number {
  return hz < 1000 ? hz / HZ_PER_MEL : MEL_AT_1000_HZ + MELS_PER_OCTAVE * Math.log2(hz / 1000);
}

function toHz(mel: number): number {
  const above = mel - MEL_AT_1000_HZ;
  return above < 0 ? mel * HZ_PER_MEL : 1000 * 2 ** (above / MELS_PER_OCTAVE);
}
