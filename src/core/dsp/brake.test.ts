import { describe, expect, it } from 'vitest';
import { Brake } from './brake.ts';

const RATE = 48_000;
const BLOCK = 128;

/** Runs a sound through in worklet-sized blocks, with the brake at `brakeAt(frame)`. */
function slow(input: Float32Array, brakeAt: (frame: number) => number): Float32Array {
  const brake = new Brake(RATE);
  const output = new Float32Array(input.length);
  for (let at = 0; at < input.length; at += BLOCK) {
    const held = Float32Array.from({ length: BLOCK }, (_, i) => brakeAt(at + i));
    const constant = held.every((x) => x === held[0]) ? held.subarray(0, 1) : held;
    brake.process([input.subarray(at, at + BLOCK)], [output.subarray(at, at + BLOCK)], constant);
  }
  return output;
}

const tone = (hz: number, frames: number) =>
  Float32Array.from({ length: frames }, (_, i) => Math.sin((2 * Math.PI * hz * i) / RATE));
/** Upward zero crossings per second. */
function pitchOf(samples: Float32Array): number {
  let crossings = 0;
  for (let i = 1; i < samples.length; i++) if (samples[i - 1]! < 0 && samples[i]! >= 0) crossings++;
  return (crossings * RATE) / samples.length;
}

describe('Brake', () => {
  it('passes the sound untouched at full speed', () => {
    const noise = Float32Array.from({ length: 64 * BLOCK }, (_, i) => Math.sin(i * i));
    expect(slow(noise, () => 0)).toEqual(noise);
  });

  it('stops over two beats, half as fast and an octave lower in the middle', () => {
    const frames = 375 * BLOCK; // one second
    const heard = slow(tone(1000, frames), (i) => i / frames);
    expect(pitchOf(heard.subarray(0.48 * RATE, 0.52 * RATE))).toBeCloseTo(500, -2);
    expect(pitchOf(heard.subarray(0.7 * RATE, 0.8 * RATE))).toBeCloseTo(250, -1.7);
    // A clean sine at every speed: no sample strays from the one the record would have there.
    const worst = heard.reduce((max, x, i) => {
      const position = i - (i * (i + 1)) / 2 / frames;
      return Math.max(max, Math.abs(x - Math.sin((2 * Math.PI * 1000 * position) / RATE)));
    }, 0);
    expect(worst).toBeLessThan(0.01);
  });

  it('stands still when it has stopped, and is back in the present when let go', () => {
    const input = tone(200, 300 * BLOCK);
    const released = 200 * BLOCK;
    const heard = slow(input, (i) => (i < released ? Math.min(1, i / (100 * BLOCK)) : 0));
    const stopped = heard.subarray(101 * BLOCK, released);
    expect(Math.max(...stopped) - Math.min(...stopped)).toBeLessThan(1e-6);
    expect(heard.subarray(released)).toEqual(input.subarray(released));
  });
});
