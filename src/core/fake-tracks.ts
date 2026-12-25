// Made-up tracks for tests in any layer. The app never imports this.
import { profileOf, type TrackProfile } from './profile.ts';
import type { Sound, TrackAnalysis } from './track.ts';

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

const ORDINARY: Sound = {
  energy: 0.5,
  glad: 0.5,
  electronic: 0.5,
  hypnotic: 0.5,
  heavy: 0.5,
  mellow: 0.5,
  soulful: 0.5,
  indie: 0.5,
};

/** Songs that nobody could take for another genre. */
export const SOUNDS = {
  rock: { ...ORDINARY, heavy: 1, mellow: 0.1, soulful: 0.1, hypnotic: 0.05, electronic: 0.2 },
  house: { ...ORDINARY, electronic: 1, glad: 0.8, energy: 0.7, mellow: 0.2, indie: 0.2 },
  jazz: { ...ORDINARY, energy: 0.2, glad: 0.3, mellow: 0.9, soulful: 0.8, electronic: 0.3 },
  hipHop: { ...ORDINARY, electronic: 0.6, soulful: 0.7, rap: 0.95 },
} satisfies Record<string, Sound>;

/** What a phone knows about a song that sounds like this. What is left out is neither one thing nor the other. */
export function soundTrack(sound: Partial<Sound>): TrackProfile {
  return profileOf(steadyTrack(120, { sound: { ...ORDINARY, ...sound } }));
}
