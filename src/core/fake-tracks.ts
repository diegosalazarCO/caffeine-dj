// Made-up tracks for tests in any layer. The app never imports this.
import { profileOf, type Sound, type TrackAnalysis, type TrackProfile } from './track.ts';

type Options = Partial<Omit<TrackAnalysis, 'grid'>> &
  Partial<TrackAnalysis['grid']> & { bars?: number };

/** A track with a machine-steady tempo. Its music ends with the last bar. */
export function steadyTrack(bpm: number, options: Options = {}): TrackAnalysis {
  const {
    bars = 128,
    firstDownbeatS = 0,
    confidence = 1,
    beatsPerBar = 4,
    feel = 'straight',
    beatsS,
    ...facts
  } = options;
  return {
    version: 1,
    musicEndS: firstDownbeatS + (bars * beatsPerBar * 60) / bpm,
    integratedLufs: -14,
    samplePeakDb: -1,
    ...facts,
    grid: {
      bpm,
      firstDownbeatS,
      confidence,
      beatsPerBar,
      feel,
      ...(beatsS && { beatsS }),
    },
  };
}

/**
 * A track played by a drummer whose tempo swings slowly up to `wander` (0.02 is 2 %) around `bpm`, and
 * whose strokes land up to `looseS` early or late.
 */
export function playedTrack(
  bpm: number,
  random: () => number,
  { wander = 0.02, looseS = 0, bars = 128, ...options }: Options & Drummer = {},
): TrackAnalysis {
  const { beatsPerBar = 4, firstDownbeatS = 0.4 } = options;
  const phases = [random(), random()].map((share) => share * 2 * Math.PI);
  const beats = [firstDownbeatS];
  for (let beat = 1; beat <= bars * beatsPerBar; beat++) {
    const swing = 0.6 * Math.sin(beat / 23 + phases[0]!) + 0.4 * Math.sin(beat / 7 + phases[1]!);
    beats.push(beats.at(-1)! + 60 / (bpm * (1 + wander * swing)));
  }
  const beatsS = beats.map((atS) => atS + looseS * (2 * random() - 1));
  const lengthS = beatsS.at(-1)! - beatsS[0]!;
  return steadyTrack((bars * beatsPerBar * 60) / lengthS, {
    ...options,
    bars,
    beatsS,
    firstDownbeatS: beatsS[0]!,
    musicEndS: beatsS.at(-1)!,
  });
}

interface Drummer {
  wander?: number;
  looseS?: number;
}

/** What a phone knows about a song that sounds like this. What is left out is neither one thing nor the other. */
export function soundTrack(sound: Partial<Sound>): TrackProfile {
  const ordinary: Sound = {
    energy: 0.5,
    glad: 0.5,
    electronic: 0.5,
    hypnotic: 0.5,
    heavy: 0.5,
    mellow: 0.5,
    soulful: 0.5,
    indie: 0.5,
  };
  return profileOf(steadyTrack(120, { sound: { ...ordinary, ...sound } }));
}

/** Repeatable random numbers from 0 to 1 (mulberry32), so that a failing test can be run again. */
export function seededRandom(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
