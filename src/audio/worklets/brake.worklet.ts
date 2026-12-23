import { Brake } from '../../core/dsp/brake.ts';

class BrakeProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'amount', defaultValue: 0, minValue: 0, maxValue: 1 }];
  }

  private readonly brake = new Brake(sampleRate);

  process(
    [input]: Float32Array[][],
    [output]: Float32Array[][],
    { amount }: Record<string, Float32Array>,
  ): boolean {
    this.brake.process(input!, output!, amount!);
    return true;
  }
}

registerProcessor('brake', BrakeProcessor);
