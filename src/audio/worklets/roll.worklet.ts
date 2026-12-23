import { Roll } from '../../core/dsp/roll.ts';

class RollProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'backS', defaultValue: 0, minValue: 0, maxValue: 2 }];
  }

  private readonly roll = new Roll(sampleRate);

  process(
    [input]: Float32Array[][],
    [output]: Float32Array[][],
    { backS }: Record<string, Float32Array>,
  ): boolean {
    this.roll.process(input!, output!, backS!);
    return true;
  }
}

registerProcessor('roll', RollProcessor);
