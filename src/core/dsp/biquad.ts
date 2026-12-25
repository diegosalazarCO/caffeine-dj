// Filters for sounds that are worked out before they are played. The deck strips use those of the browser.
import { dbToGain } from '../lib/decibels.ts';

export type FilterKind = 'highPass' | 'lowPass' | 'bell' | 'highShelf';

export interface Filter {
  readonly kind: FilterKind;
  readonly hz: number;
  readonly q: number;
  /** Only for a bell and a shelf. */
  readonly gainDb?: number;
}

/** The filters of the Audio EQ Cookbook by Robert Bristow-Johnson, which browsers use too. */
function weightsOf({ kind, hz, q, gainDb = 0 }: Filter, sampleRate: number) {
  const turn = (2 * Math.PI * hz) / sampleRate;
  const cos = Math.cos(turn);
  const alpha = Math.sin(turn) / (2 * q);
  const gain = dbToGain(gainDb / 2);
  switch (kind) {
    case 'highPass':
      return [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2, 1 + alpha, -2 * cos, 1 - alpha] as const;
    case 'lowPass':
      return [(1 - cos) / 2, 1 - cos, (1 - cos) / 2, 1 + alpha, -2 * cos, 1 - alpha] as const;
    case 'bell': {
      const [up, down] = [alpha * gain, alpha / gain];
      return [1 + up, -2 * cos, 1 - up, 1 + down, -2 * cos, 1 - down] as const;
    }
    case 'highShelf': {
      const [sum, difference, slope] = [gain + 1, gain - 1, 2 * Math.sqrt(gain) * alpha];
      return [
        gain * (sum + difference * cos + slope),
        -2 * gain * (difference + sum * cos),
        gain * (sum + difference * cos - slope),
        sum - difference * cos + slope,
        2 * (difference - sum * cos),
        sum - difference * cos - slope,
      ] as const;
    }
  }
}

/** One channel after a filter. The one that goes in stays as it is. */
export function filtered(
  samples: Float32Array,
  filter: Filter,
  sampleRate: number,
): Float32Array<ArrayBuffer> {
  const [b0, b1, b2, a0, a1, a2] = weightsOf(filter, sampleRate);
  const out = new Float32Array(samples.length);
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i]!;
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    out[i] = y;
  }
  return out;
}

/**
 * What an ear makes of a sound: the two filters of ITU-R BS.1770, for any sample rate. The standard names the corner of its
 * shelf, 1682 Hz. The cookbook wants the middle of the slope.
 */
const EAR: readonly Filter[] = [
  { kind: 'highShelf', hz: 1499, q: 0.7072, gainDb: 4 },
  { kind: 'highPass', hz: 38.14, q: 0.5003 },
];

/** One channel as a loudness meter hears it. The power of the result is the loudness. */
export const asHeard = (samples: Float32Array, sampleRate: number): Float32Array<ArrayBuffer> =>
  EAR.reduce<Float32Array<ArrayBuffer>>(
    (sound, filter) => filtered(sound, filter, sampleRate),
    new Float32Array(samples),
  );
