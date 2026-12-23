import { describe, expect, it } from 'vitest';
import { Flanger } from './flanger.ts';

const RATE = 48_000;

function flange(input: Float32Array[], wet: number, feedback: number): Float32Array[] {
  const flanger = new Flanger(RATE);
  const outputs = input.map((samples) => new Float32Array(samples.length));
  for (let at = 0; at < input[0]!.length; at += 128) {
    const block = (samples: Float32Array) => samples.subarray(at, at + 128);
    flanger.process(
      input.map(block),
      outputs.map(block),
      Float32Array.of(wet),
      new Float32Array(128).fill(feedback),
    );
  }
  return outputs;
}

const impulse = (at: number, length: number) => {
  const samples = new Float32Array(length);
  samples[at] = 1;
  return samples;
};
const loudestAfter = (samples: Float32Array, from: number) => {
  const tail = samples.subarray(from).map(Math.abs);
  return from + tail.indexOf(tail.reduce((a, b) => Math.max(a, b)));
};

describe('Flanger', () => {
  it('passes the sound untouched while it is dry, whatever the feedback', () => {
    const noise = Float32Array.from({ length: 4096 }, (_, i) => Math.sin(i * i));
    const [left, right] = flange([noise, noise], 0, 0.7);
    expect(left).toEqual(noise);
    expect(right).toEqual(noise);
  });

  it('plays mono sound on both sides', () => {
    const out = [new Float32Array(128), new Float32Array(128)];
    const dry = new Float32Array(1);
    new Flanger(RATE).process([new Float32Array(128).fill(0.5)], out, dry, dry);
    expect(out.map((channel) => channel[127])).toEqual([0.5, 0.5]);
  });

  it('follows a control that moves inside a block', () => {
    const flanger = new Flanger(RATE);
    const steady = [new Float32Array(1024).fill(0.5)];
    flanger.process(steady, [new Float32Array(1024)], Float32Array.of(1), Float32Array.of(0));
    const out = [new Float32Array(4)];
    flanger.process(steady, out, Float32Array.of(0, 0.5, 1, 1), new Float32Array(4));
    expect([...out[0]!].map((x) => x.toFixed(3))).toEqual(['0.500', '0.750', '1.000', '1.000']);
  });

  it('adds one copy that moves between 1 and 5 ms', () => {
    // The left channel starts at the shortest delay and reaches the longest after two seconds.
    const early = flange([impulse(10, 1024)], 1, 0)[0]!;
    expect(loudestAfter(early, 11) - 10).toBe(48);
    const late = flange([impulse(2 * RATE, 2 * RATE + 1024)], 1, 0)[0]!;
    expect(loudestAfter(late, 2 * RATE + 1) - 2 * RATE).toBe(240);
  });

  it('sweeps the channels a quarter turn apart', () => {
    const click = impulse(10, 1024);
    const [left, right] = flange([click, click], 1, 0);
    expect(loudestAfter(right!, 11) - loudestAfter(left!, 11)).toBeGreaterThan(90);
  });

  it('repeats the copy with feedback, and always dies away', () => {
    const [out] = flange([impulse(10, RATE)], 1, 0.7);
    const at = (n: number) => Math.max(...out!.subarray(10 + n * 48 - 2, 10 + n * 48 + 3));
    expect(at(2) / at(1)).toBeCloseTo(0.7, 1);
    expect(Math.max(...out!.subarray(RATE / 2))).toBeLessThan(1e-3);
  });
});
