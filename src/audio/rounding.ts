import { bend } from '../core/dsp/bend.ts';

/**
 * From `KNEE` on, peaks are rounded off, and none gets past `CEILING`. As samples. Between songs of the usual loudness this
 * changes the band by something 26 dB below it. A knee at .5 would gain half a dB and leave more of the peaks to the limiter.
 */
const [KNEE, CEILING] = [0.4, 0.8];
/** Up to here the curve is drawn, 12 dB over full scale. Between the loudest songs the highest peak that was measured had 10. */
const REACH = 4;
/** Odd, so that silence stays silent. */
const POINTS = 4097;

/**
 * Rounds off the peaks of our own band, as is done with drums in a studio. A finished song has had that long ago. Without it,
 * a band that is as loud as the songs makes the limiter pull everything down, by 4 dB in a usual bridge and by 11 in the worst.
 *
 * It delays nothing, so it does without oversampling: the overtones that fold back are 38 dB below the band at least.
 */
export function createRounding(ctx: BaseAudioContext): { input: AudioNode; output: AudioNode } {
  const input = new GainNode(ctx, { gain: 1 / REACH });
  const curve = Float32Array.from({ length: POINTS }, (_, i) =>
    bend(REACH * ((2 * i) / (POINTS - 1) - 1), KNEE, CEILING),
  );
  const output = new WaveShaperNode(ctx, { curve, oversample: 'none' });
  input.connect(output);
  return { input, output };
}
