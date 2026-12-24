import { createRepeats } from './effects.ts';
import { createHighPass } from './filters.ts';

/** The repeats leave the bass to the music, where a second one would only be mud. */
const REPEATS_FROM_HZ = 250;
/** Follows the tempo slowly enough that repeats already sounding hardly change pitch. */
const RETIME_S = 0.1;

/** Repeats the sound one beat later, again and again. A whole beat fits every metre and feel. */
export interface Echo {
  readonly input: AudioNode;
  readonly output: AudioNode;
  /** How much goes in, how much is heard, and how much of every repeat repeats again. */
  readonly send: AudioParam;
  readonly wet: AudioParam;
  readonly feedback: AudioParam;
  /** Repeats after `beatS` seconds from `atS` on. Takes back what was said for later, as that may be of a mix that was given up. */
  setBeat(beatS: number, atS: number): void;
}

/** Needs `loadWorklets` first. */
export function createEcho(ctx: BaseAudioContext): Echo {
  const through = new GainNode(ctx);
  const output = new GainNode(ctx);
  const send = new GainNode(ctx, { gain: 0 });
  const wet = new GainNode(ctx, { gain: 0 });
  const highPass = createHighPass(ctx);
  highPass.frequency.value = REPEATS_FROM_HZ;
  const { node, everyS, feedback } = createRepeats(ctx);

  through.connect(output);
  through.connect(send).connect(highPass).connect(node).connect(wet).connect(output);
  return {
    input: through,
    output,
    send: send.gain,
    wet: wet.gain,
    feedback,
    setBeat: (beatS, atS) =>
      void everyS.cancelScheduledValues(atS).setTargetAtTime(beatS, atS, RETIME_S),
  };
}
