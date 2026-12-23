import { describe, expect, it } from 'vitest';
import { dbToGain } from '../lib/decibels.ts';
import { LookaheadLimiter } from './limiter.ts';

const RATE = 48_000;
const CEILING = dbToGain(-1);
const DELAY = 240; // 5 ms

/** Runs whole channels through in the 128-frame blocks a worklet gets. */
function limit(channels: Float32Array[]): Float32Array[] {
  const limiter = new LookaheadLimiter({
    sampleRate: RATE,
    ceilingDb: -1,
    lookaheadMs: 5,
    releaseMs: 80,
  });
  expect(limiter.delayFrames).toBe(DELAY);
  const outputs = channels.map((samples) => new Float32Array(samples.length));
  for (let at = 0; at < channels[0]!.length; at += 128) {
    const block = (samples: Float32Array) => samples.subarray(at, at + 128);
    limiter.process(channels.map(block), outputs.map(block));
  }
  return outputs;
}

const tone = (gain: (i: number) => number, hz = 220) =>
  Float32Array.from(
    { length: RATE },
    (_, i) => gain(i) * Math.sin((2 * Math.PI * hz * i) / RATE + 1),
  );
const peak = (samples: Float32Array) => samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0);

describe('LookaheadLimiter', () => {
  it('only delays sound that is under the ceiling', () => {
    const quiet = tone(() => 0.85);
    const [out] = limit([quiet]);
    expect(out!.subarray(DELAY)).toEqual(quiet.subarray(0, RATE - DELAY));
    expect(peak(out!.subarray(0, DELAY))).toBe(0);
  });

  it('holds the ceiling on bursts and single-sample spikes', () => {
    const loud = tone((i) => (i % 9000 < 4000 ? 2.5 : 0.3), 90);
    for (let i = 500; i < RATE; i += 3777) loud[i] = i % 2 ? 3.9 : -3.9;
    expect(peak(limit([loud])[0]!)).toBeLessThanOrEqual(Math.fround(CEILING));
  });

  it('turns down before the peak arrives, without a jump', () => {
    // On a constant, output divided by input is the gain, so nothing can hide behind the final clamp.
    const step = Float32Array.from({ length: RATE }, (_, i) => (i < 10_000 ? 0.5 : 4));
    const [out] = limit([step]);
    const gains = Array.from({ length: RATE - DELAY }, (_, i) => out![i + DELAY]! / step[i]!);
    const largestMove = gains
      .slice(1)
      .reduce((max, g, i) => Math.max(max, Math.abs(g - gains[i]!)), 0);
    expect(gains[10_000 - DELAY - 1]).toBeCloseTo(1, 6);
    expect(gains[10_000]).toBeCloseTo(CEILING / 4, 6);
    expect(largestMove).toBeLessThan(1.01 / DELAY);
  });

  it('is all the way down for a peak of a single sample', () => {
    // Its neighbours are under the ceiling, so they show the gain without the clamp.
    const spike = new Float32Array(RATE).fill(0.5);
    spike[10_000] = 4;
    const [out] = limit([spike]);
    expect(out![10_000 + DELAY - 1]! / 0.5).toBeCloseTo(CEILING / 4, 2);
    expect(out![10_000 + DELAY + 1]! / 0.5).toBeCloseTo(CEILING / 4, 2);
  });

  it('lets go again after a peak, but not at once', () => {
    const samples = tone((i) => (i < 5000 ? 2 : 0.5));
    const [out] = limit([samples]);
    const soon = 5000 + DELAY + 0.03 * RATE;
    expect(peak(out!.subarray(soon, soon + 300)) / 0.5).toBeLessThan(0.8);
    const atEnd = (x: Float32Array, shift: number) => peak(x.subarray(RATE - 2000 + shift));
    expect(atEnd(out!, 0) / atEnd(samples, -DELAY)).toBeCloseTo(1, 3);
  });

  it('plays mono sound on both sides', () => {
    const limiter = new LookaheadLimiter({
      sampleRate: RATE,
      ceilingDb: -1,
      lookaheadMs: 1,
      releaseMs: 80,
    });
    const out = [new Float32Array(128), new Float32Array(128)];
    limiter.process([new Float32Array(128).fill(0.5)], out);
    expect(out.map((channel) => channel[127])).toEqual([0.5, 0.5]);
  });

  it('turns both channels down together', () => {
    const [left, right] = limit([tone((i) => (i > 9000 ? 3 : 0.2)), tone(() => 0.1)]);
    const ratio = peak(right!.subarray(20_000)) / 0.1;
    expect(ratio).toBeCloseTo(CEILING / 3, 2);
    expect(peak(left!)).toBeLessThanOrEqual(Math.fround(CEILING));
  });
});
