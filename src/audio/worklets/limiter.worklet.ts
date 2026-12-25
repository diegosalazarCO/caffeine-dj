import { LookaheadLimiter, MASTER_LIMITER } from '../../core/dsp/limiter.ts';

class LimiterProcessor extends AudioWorkletProcessor {
  private readonly limiter = new LookaheadLimiter({ sampleRate, ...MASTER_LIMITER });

  process([input]: Float32Array[][], [output]: Float32Array[][]): boolean {
    this.limiter.process(input!, output!);
    return true;
  }
}

registerProcessor('limiter', LimiterProcessor);
