import { LookaheadLimiter } from '../../core/dsp/limiter.ts';

class LimiterProcessor extends AudioWorkletProcessor {
  private readonly limiter = new LookaheadLimiter({
    sampleRate,
    ceilingDb: -1, // leaves room for the waveform to rise between samples
    lookaheadMs: 5,
    releaseMs: 80,
  });

  process([input]: Float32Array[][], [output]: Float32Array[][]): boolean {
    this.limiter.process(input!, output!);
    return true;
  }
}

registerProcessor('limiter', LimiterProcessor);
