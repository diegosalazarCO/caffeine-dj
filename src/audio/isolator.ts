import { NO_RESONANCE_DB } from './filters.ts';

const LOW_MID_HZ = 250;
const MID_HIGH_HZ = 2500;

export interface Isolator {
  input: AudioNode;
  output: AudioNode;
  /** Band gains. All at 1, every frequency passes at its own level. */
  low: AudioParam;
  mid: AudioParam;
  high: AudioParam;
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
  steep(ctx, input, 'lowpass', LOW_MID_HZ)
    // Matches the phase that the upper crossover gives the other two bands.
    .connect(
      new BiquadFilterNode(ctx, { type: 'allpass', frequency: MID_HIGH_HZ, Q: Math.SQRT1_2 }),
    )
    .connect(low);
  steep(ctx, above, 'lowpass', MID_HIGH_HZ).connect(mid);
  steep(ctx, above, 'highpass', MID_HIGH_HZ).connect(high);
  for (const band of [low, mid, high]) band.connect(output);

  return { input, output, low: low.gain, mid: mid.gain, high: high.gain };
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
