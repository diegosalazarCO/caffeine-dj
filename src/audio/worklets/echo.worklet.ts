import { Echo } from '../../core/dsp/echo.ts';

const LONGEST_S = 2;

class EchoProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'everyS', defaultValue: 0.5, minValue: 0.01, maxValue: LONGEST_S },
      // Near 1 the repeats would never die away.
      { name: 'feedback', defaultValue: 0, minValue: 0, maxValue: 0.92 },
    ];
  }

  private readonly echo = new Echo(sampleRate, LONGEST_S);

  process(
    [input]: Float32Array[][],
    [output]: Float32Array[][],
    { everyS, feedback }: Record<string, Float32Array>,
  ): boolean {
    this.echo.process(input!, output!, everyS!, feedback!);
    return true;
  }
}

registerProcessor('echo', EchoProcessor);
