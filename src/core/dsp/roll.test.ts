import { describe, expect, it } from 'vitest';
import { blend, glitch } from '../plans.ts';
import { Roll, ROLL_FADE_S, rollJumps, type RollJump } from './roll.ts';

const RATE = 48_000;
const BLOCK = 128;
const BEAT_S = 0.5;
const FADE = ROLL_FADE_S * RATE;

/** Runs a sound through in worklet-sized blocks, making the jumps as the deck strip schedules them. */
function repeat(input: Float32Array, jumps: readonly RollJump[]): Float32Array {
  const roll = new Roll(RATE);
  const output = new Float32Array(input.length);
  const backAt = (frame: number) =>
    jumps.findLast(({ atS }) => frame >= Math.round((atS - ROLL_FADE_S) * RATE))?.backS ?? 0;
  for (let at = 0; at < input.length; at += BLOCK) {
    const back = Float32Array.from({ length: BLOCK }, (_, i) => backAt(at + i));
    roll.process([input.subarray(at, at + BLOCK)], [output.subarray(at, at + BLOCK)], back);
  }
  return output;
}

/** Never repeats by itself, so that a sample says where it came from. */
const ramp = (seconds: number) =>
  Float32Array.from({ length: Math.ceil((seconds * RATE) / BLOCK) * BLOCK }, (_, i) => i / RATE);
const steadyBeats = (beats: number) =>
  Array.from({ length: beats + 1 }, (_, beat) => beat * BEAT_S);

describe('rollJumps', () => {
  const lane = glitch(8, 4, 'straight').outgoing.roll!;

  it('repeats the first beat, then its half, quarter and eighth, always from its start', () => {
    const jumps = rollJumps(lane, steadyBeats(32), 16);
    // Beat 24 plays once. The slice came round last a beat, a half, a quarter and an eighth ago.
    expect(jumps).toEqual([
      { atS: 12.5, backS: BEAT_S },
      { atS: 14.25, backS: BEAT_S / 2 },
      { atS: 15.125, backS: BEAT_S / 4 },
      { atS: 15.5625, backS: BEAT_S / 8 },
      { atS: 16, backS: 0 },
    ]);
  });

  it('keeps even repeats when the drummer does not, and ends where the drummer is', () => {
    const uneven = steadyBeats(32).map((atS, beat) => atS + 0.01 * Math.sin(beat * 2));
    const jumps = rollJumps(lane, uneven, uneven[32]!);
    const whole = (uneven[28]! - uneven[24]!) / 4;
    expect(jumps[0]!.atS).toBeCloseTo(uneven[24]! + whole, 9);
    expect(jumps[0]!.backS).toBeCloseTo(whole, 9);
    expect(jumps.at(-1)).toEqual({ atS: uneven[32], backS: 0 });
  });

  it('goes on past the last beat it knows until its end, as a held build does', () => {
    const jumps = rollJumps([[0, 1, 'step']], steadyBeats(4), 3.2);
    expect(jumps).toEqual([
      { atS: 0.5, backS: 0.5 },
      { atS: 3.2, backS: 0 },
    ]);
  });

  it('restarts the slice where a length does not fit', () => {
    // Three beats of a triplet feel hold 4.5 repeats of a third. The half one has been a sixth long.
    const jumps = rollJumps(glitch(8, 3, 'triplet').outgoing.roll!, steadyBeats(24), 12);
    const atLine = jumps.find(({ atS }) => Math.abs(atS - 11.25) < 1e-9)!;
    expect(atLine.backS).toBeCloseTo(BEAT_S / 6, 9);
  });

  it('has nothing to do without a roll', () => {
    expect(rollJumps(blend(8, 4).outgoing.roll ?? [], steadyBeats(32), 16)).toEqual([]);
  });
});

describe('Roll', () => {
  it('passes the sound untouched at rest', () => {
    const noise = Float32Array.from({ length: 64 * BLOCK }, (_, i) => Math.sin(i * i));
    expect(repeat(noise, [])).toEqual(noise);
  });

  it('plays the same slice again, and picks up the music exactly at the end', () => {
    const input = ramp(5);
    const points = [
      [2, 1, 'step'],
      [4, 1 / 2, 'step'],
      [6, 0, 'step'],
    ] as const;
    const heard = repeat(input, rollJumps(points, steadyBeats(6), 3));
    const expected = (frame: number) => {
      const beat = frame / RATE / BEAT_S;
      if (beat < 2 || beat >= 6) return input[frame]!;
      const length = beat < 4 ? 1 : 1 / 2;
      return input[Math.round((2 + (beat % length)) * BEAT_S * RATE)]!;
    };
    let strayed = 0;
    for (let i = 0; i < heard.length; i++) {
      const intoSlice = i % (0.25 * RATE);
      // The crossfade before each line belongs to both sides.
      if (intoSlice > 0.25 * RATE - FADE - 2) continue;
      strayed = Math.max(strayed, Math.abs(heard[i]! - expected(i)));
    }
    expect(strayed).toBeLessThan(2 / RATE);
  });

  it('never jumps between two samples', () => {
    const input = Float32Array.from({ length: 1000 * BLOCK }, (_, i) =>
      Math.sin((2 * Math.PI * 97 * i) / RATE),
    );
    const heard = repeat(input, rollJumps([[1, 1 / 8, 'step']], steadyBeats(4), 2));
    const largest = (x: Float32Array) =>
      x.reduce((max, y, i) => (i ? Math.max(max, Math.abs(y - x[i - 1]!)) : 0), 0);
    expect(largest(input)).toBeCloseTo(0.0127, 3);
    // Two fades of 5 ms cross at most the full height of the wave twice over.
    expect(largest(heard)).toBeLessThan(largest(input) + 2 / FADE);
  });
});
