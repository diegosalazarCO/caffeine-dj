// Holds a beat grid against the attacks that are really in a file.
import { decodeMono } from '../shared/ffmpeg.ts';
import { sourceAtBeat, wholeBars } from '../src/core/grid.ts';
import { quantile, roundTo } from '../src/core/lib/stats.ts';
import type { TrackAnalysis } from '../src/core/track.ts';

const RATE = 48_000;
/** 1 ms: the resolution of the answer. */
const HOP = RATE / 1000;
/** An attack is a rise in energy from the last 16 ms to the next. Soft strings need that long. */
const REACH = 16;
/**
 * The strongest attacks of a stretch count, four for every beat: where hats play sixteenths, those between the beats
 * are as sharp as those on them. So a grid that is off by a whole sixteenth passes.
 */
const PER_BEAT = 4;

export interface BeatError {
  readonly fromS: number;
  /** Median distance from a beat to the nearest strong attack. A grid that is 30 ms off reads 20 or more. */
  readonly medianMs: number;
}

/** Checks every 30 seconds of a file by itself, so that a grid that slips halfway shows. */
export function beatErrors(file: string, track: TrackAnalysis, windowS = 30): BeatError[] {
  const { grid, musicEndS } = track;
  const rise = energyRise(decodeMono(file, RATE));
  const beatCount = wholeBars(track) * grid.beatsPerBar;
  const beats = Array.from({ length: beatCount }, (_, beat) => sourceAtBeat(grid, beat));
  const windows = Math.max(1, Math.round(musicEndS / windowS));
  return Array.from({ length: windows }, (_, i) => {
    const fromS = i * windowS;
    const toS = i === windows - 1 ? musicEndS : fromS + windowS;
    const inside = beats.filter((beatS) => beatS >= fromS && beatS < toS);
    const attacks = strongest(rise, fromS, toS, PER_BEAT * inside.length);
    const errors = inside
      .map((beatS) => Math.min(...attacks.map((attackS) => Math.abs(attackS - beatS))))
      // A beat inside a held chord has no attack anywhere near, and says nothing about the grid.
      .filter((errorS) => errorS < 30 / grid.bpm);
    return { fromS, medianMs: roundTo(1000 * quantile(errors, 0.5), 1) };
  });
}

/** For every millisecond of sound at 48 kHz, how much louder it gets there. Peaks exactly on a click. */
export function energyRise(samples: Float32Array): Float64Array {
  // The difference between neighbours is mostly treble, where attacks are sharp and basslines are not.
  const energyUpTo = new Float64Array(Math.floor(samples.length / HOP) + 1);
  for (let ms = 1; ms < energyUpTo.length; ms++) {
    let energy = 0;
    for (let i = Math.max(1, (ms - 1) * HOP); i < ms * HOP; i++)
      energy += (samples[i]! - samples[i - 1]!) ** 2;
    energyUpTo[ms] = energyUpTo[ms - 1]! + energy;
  }
  const last = energyUpTo.length - 1;
  // Keeps the rustle of a silent stretch from counting as an attack.
  const floor = (0.05 * REACH * energyUpTo[last]!) / last + 1e-12;
  return energyUpTo.map((energy, ms) => {
    const after = energyUpTo[Math.min(last, ms + REACH)]! - energy;
    const before = energy - energyUpTo[Math.max(0, ms - REACH)]!;
    return Math.log((after + floor) / (before + floor));
  });
}

/** Times of the highest separate peaks in a stretch. */
function strongest(rise: Float64Array, fromS: number, toS: number, count: number): number[] {
  const peaks: number[] = [];
  for (let ms = Math.round(fromS * 1000); ms < Math.min(rise.length, toS * 1000); ms++) {
    const around = rise.subarray(Math.max(0, ms - 2 * REACH), ms + 2 * REACH + 1);
    if (rise[ms]! > 0 && around.every((other) => other <= rise[ms]!)) peaks.push(ms);
  }
  return peaks
    .sort((a, b) => rise[b]! - rise[a]!)
    .slice(0, count)
    .map((ms) => ms / 1000);
}
