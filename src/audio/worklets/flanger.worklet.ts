import { Flanger } from '../../core/dsp/flanger.ts';

class FlangerProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'wet', defaultValue: 0, minValue: 0, maxValue: 1 },
      // Near 1 the repeats would never die away.
      { name: 'feedback', defaultValue: 0, minValue: 0, maxValue: 0.92 },
    ];
  }

  private readonly flanger = new Flanger(sampleRate);

  process(
    [input]: Float32Array[][],
    [output]: Float32Array[][],
    { wet, feedback }: Record<string, Float32Array>,
  ): boolean {
    this.flanger.process(input!, output!, wet!, feedback!);
    return true;
  }
}

registerProcessor('flanger', FlangerProcessor);
