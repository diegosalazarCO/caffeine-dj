import { LOW_MID_HZ, MID_HIGH_HZ } from '../core/plan.ts';
import type { Band } from '../core/track.ts';
import { NO_RESONANCE_DB } from './filters.ts';

export interface Isolator {
  input: AudioNode;
  output: AudioNode;
  /** Band gains. All at 1, every frequency passes at its own level. */
  low: AudioParam;
  mid: AudioParam;
  high: AudioParam;
  /** Each band as it comes in, whatever its gain is. */
  bands: Readonly<Record<Band, AudioNode>>;
}

/**
 * Three-band equaliser that can close a band completely. The crossovers are fourth-order
 * Linkwitz-Riley filters: two Butterworth filters in a row, whose bands add up flat again.
 */
export function createIsolator(ctx: BaseAudioContext): Isolator {
  const input = new GainNode(ctx);
  const output = new GainNode(ctx);
  const bandGain = () => new GainNode(ctx);
  const [low, mid, high] = [bandGain(), bandGain(), bandGain()];

  const above = steep(ctx, input, 'highpass', LOW_MID_HZ);
  const bands = {
    // The all-pass matches the phase that the upper crossover gives the other two bands.
    low: steep(ctx, input, 'lowpass', LOW_MID_HZ).connect(
      new BiquadFilterNode(ctx, { type: 'allpass', frequency: MID_HIGH_HZ, Q: Math.SQRT1_2 }),
    ),
    mid: steep(ctx, above, 'lowpass', MID_HIGH_HZ),
    high: steep(ctx, above, 'highpass', MID_HIGH_HZ),
  };
  bands.low.connect(low);
  bands.mid.connect(mid);
  bands.high.connect(high);
  for (const band of [low, mid, high]) band.connect(output);

  return { input, output, low: low.gain, mid: mid.gain, high: high.gain, bands };
}

function steep(
  ctx: BaseAudioContext,
  source: AudioNode,
  type: 'lowpass' | 'highpass',
  frequency: number,
): AudioNode {
  const butterworth = () => new BiquadFilterNode(ctx, { type, frequency, Q: NO_RESONANCE_DB });
  return source.connect(butterworth()).connect(butterworth());
}
