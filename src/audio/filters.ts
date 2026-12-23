import { gainToDb } from '../core/lib/decibels.ts';
import { HPF_OFF_HZ } from '../core/plan.ts';

/** Web Audio takes the `Q` of a low-pass or high-pass in dB. At this value it adds no resonance. */
export const NO_RESONANCE_DB = gainToDb(Math.SQRT1_2);

/**
 * Where a high-pass rests, below anything audible. At 0 Hz the browser replaces the filter with a
 * bypass a third of a second later, and that jump is a loud click.
 */
export const PARKED_HZ = 10;

export function createHighPass(ctx: BaseAudioContext): BiquadFilterNode {
  return new BiquadFilterNode(ctx, {
    type: 'highpass',
    frequency: PARKED_HZ,
    Q: NO_RESONANCE_DB,
  });
}

/** Cutoff for a value of an `hpf` lane. */
export function highPassHz(laneHz: number): number {
  return laneHz <= HPF_OFF_HZ ? PARKED_HZ : laneHz;
}
