// Synthetic music whose every beat is known, so a test can say exactly when a kick should sound.
import { sourceAtBeat } from '../../../src/core/grid.ts';
import { seededRandom } from '../../../src/core/fake-tracks.ts';
import type { TrackAnalysis } from '../../../src/core/track.ts';

export interface Music {
  /** The kick plays on every beat of this grid, even or not. */
  readonly analysis: TrackAnalysis;
  /** One bass note per beat, in Hz, over and over. */
  readonly bassHz: readonly number[];
  readonly hats?: boolean;
  /** A kick on every so many beats and nothing else. */
  readonly onlyKickEvery?: number;
  /** One endless note and nothing else. Every click stands out against it. */
  readonly droneHz?: number;
}

/** Four-to-the-floor kick, off-beat bass and hats, in stereo. */
export function perform(
  { analysis, bassHz, hats = true, onlyKickEvery, droneHz }: Music,
  sampleRate: number,
): Float32Array<ArrayBuffer>[] {
  const { grid, musicEndS } = analysis;
  const frames = Math.round((musicEndS + 0.1) * sampleRate);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const random = seededRandom(Math.round(grid.bpm));

  /** Adds a sound that starts at `atS`. `sound` gets the seconds since then. */
  const add = (atS: number, lengthS: number, pan: number, sound: (age: number) => number) => {
    const first = Math.ceil(atS * sampleRate);
    const last = Math.min(frames, first + Math.round(lengthS * sampleRate));
    for (let i = first; i < last; i++) {
      const x = sound(i / sampleRate - atS);
      left[i]! += x * (1 - pan);
      right[i]! += x * (1 + pan);
    }
  };

  if (droneHz) {
    add(0, musicEndS, 0, (age) => 0.5 * Math.min(1, age / 0.05) * sine(droneHz, age));
    return [left, right];
  }
  for (let beat = 0; ; beat++) {
    const atS = sourceAtBeat(grid, beat);
    if (atS > musicEndS - 0.01) return [left, right];
    const beatS = sourceAtBeat(grid, beat + 1) - atS;
    if (beat % (onlyKickEvery ?? 1) === 0) add(atS, KICK_S, 0, kick);
    if (onlyKickEvery) continue;
    const note = bassHz[beat % bassHz.length]!;
    add(atS + beatS / 2, beatS * 0.45, 0, (age) => {
      const fade = Math.min(1, age / 0.005, (beatS * 0.45 - age) / 0.02);
      return 0.22 * fade * (sine(note, age) + 0.4 * sine(2 * note, age));
    });
    if (hats)
      add(atS + beatS / 2, 0.06, 0.3, (age) => 0.12 * Math.exp(-age * 70) * (2 * random() - 1));
  }
}

const KICK_S = 0.3;

/** Falls from 160 to 50 Hz, like a drum machine, and fades out completely. */
function kick(age: number): number {
  const phase = 50 * age + (110 / 35) * (1 - Math.exp(-age * 35));
  const fade = Math.min(1, (KICK_S - age) / 0.05);
  return 0.7 * fade * Math.exp(-age * 14) * Math.sin(2 * Math.PI * phase);
}

const sine = (hz: number, t: number) => Math.sin(2 * Math.PI * hz * t);
