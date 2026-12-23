import { Build } from './build.ts';
import { createLimiter } from './effects.ts';
import { Pad } from './pad.ts';
import { settle } from './params.ts';

/** Everything after the two decks: Build, the pad, and the limiter that protects the speakers. */
export class MasterRack {
  readonly input: AudioNode;
  readonly output: AudioNode;
  readonly build: Build;
  readonly pad: Pad;
  private readonly volume: AudioParam;

  /** Needs `loadWorklets` first. */
  constructor(ctx: BaseAudioContext) {
    this.build = new Build(ctx);
    this.pad = new Pad(ctx);
    const volume = new GainNode(ctx);
    this.build.output.connect(this.pad.input);
    this.pad.output.connect(createLimiter(ctx)).connect(volume);
    this.input = this.build.input;
    this.output = volume;
    this.volume = volume.gain;
  }

  fadeTo(volume: 0 | 1, nowS: number, byS: number): void {
    settle(this.volume, volume, nowS, byS);
  }
}
