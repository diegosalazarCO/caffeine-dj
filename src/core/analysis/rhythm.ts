// Puts the pulse together: its tempo, its beats, its bars, and how far to trust them.
import { mean, quantile, roundTo } from '../lib/stats.ts';
import type { BeatsPerBar, Feel } from '../track.ts';
import { findBars, halfBeatsOf, metreOf, repetition, type HalfBeats, type Senses } from './bars.ts';
import { trackBeats } from './beats.ts';
import { frameAt, startOfMusic } from './hearing.ts';
import {
  findPulse,
  longestSlide,
  offBeatsOf,
  type BeatTracker,
  type FixedTempo,
  type Pulse,
} from './pulse.ts';
import { tempoCurves } from './tempo.ts';

export interface Rhythm {
  /** All beats from the first downbeat on. */
  readonly beatsS: readonly number[];
  /** Left out when the tempo wanders. */
  readonly fixed?: FixedTempo;
  readonly beatsPerBar: BeatsPerBar;
  readonly feel: Feel;
  /** 0 to 1. At 0.5 a grid is more often right than wrong. */
  readonly confidence: number;
}

/** Fewer beats than this are no evidence. */
const FEWEST_BEATS = 16;
/** Strokes as soft as this say nothing. */
const ALMOST_NOTHING = 0.02;

/** Null where there is not enough music to tell. */
export function findRhythm(senses: Senses, attacks: Float32Array, endS: number): Rhythm | null {
  const reading = bestReading(senses, attacks, endS);
  if (!reading) return null;
  const { half, support, beatsPerBar } = reading;
  const { offset, onBeat } = findBars(half, beatsPerBar, startOfMusic(senses.heard));
  const pulse = offset % 2 ? offBeatsOf(reading.pulse, attacks, endS) : reading.pulse;
  const oneS = half.timesS[offset]!;
  const one = pulse.beatsS.findIndex((atS, i) => nearer(oneS, atS, pulse.beatsS[i + 1]));
  const beatsS = pulse.beatsS.slice(one % beatsPerBar);
  return {
    ...pulse,
    beatsS,
    beatsPerBar,
    feel: feelOf(beatsS, senses),
    confidence: roundTo(
      confidenceOf(support, shareOfHits(beatsS, senses), onBeat) *
        (pulse.fixed ? 1 : consistency(beatsS, senses)),
      3,
    ),
  };
}

interface Reading {
  readonly pulse: Pulse;
  readonly half: HalfBeats;
  readonly beatsPerBar: BeatsPerBar;
  readonly support: number;
}

/**
 * Two thirds or three quarters of the tempo can repeat nearly as well over a few beats. But only at the
 * right one are the bars alike too and the beats strong, so every candidate is played through before one
 * is chosen.
 */
function bestReading(senses: Senses, attacks: Float32Array, endS: number): Reading | null {
  const { onsets } = senses;
  const strokes = onsets.all.map((stroke, i) => stroke + 0.5 * onsets.low[i]!);
  const track: BeatTracker = (bpmAt) => trackBeats(strokes, bpmAt).filter((atS) => atS <= endS);
  let best: Reading | null = null;
  let toBeat = -Infinity;
  for (const { bpmAt, support, appeal } of tempoCurves(onsets.all)) {
    if (appeal + 0.7 < toBeat) continue; // not even with perfect bars and beats
    const roughS = track(bpmAt);
    if (roughS.length < FEWEST_BEATS) continue;
    const pulse = findPulse(attacks, roughS, track, endS);
    const half = halfBeatsOf(pulse.beatsS, senses);
    const beatsPerBar = metreOf(half);
    const value =
      appeal +
      0.5 * repetition(half, 2 * beatsPerBar) +
      0.2 * standOut(pulse.beatsS, senses, [1 / 3, 2 / 3]);
    if (value <= toBeat) continue;
    best = { pulse, half, beatsPerBar, support };
    toBeat = value + 0.05; // the first is the most likely, so it takes more than a hair
  }
  return best;
}

function nearer(targetS: number, atS: number, nextS = Infinity): boolean {
  return Math.abs(atS - targetS) <= Math.abs(nextS - targetS);
}

/** How strongly sounds start at some place between each beat and the next. 0 is on the beats. */
function strokesAt(beatsS: readonly number[], { onsets }: Senses, place: number): number[] {
  return beatsS.slice(1).map((nextS, i) => {
    const frame = frameAt(beatsS[i]! + place * (nextS - beatsS[i]!));
    return Math.max(...[-1, 0, 1].map((near) => onsets.all[frame + near] ?? 0));
  });
}

/**
 * How much stronger the beats are than some places between them, from -1 to 1. Fast music in three, heard
 * at two thirds of its tempo, has strokes as strong at the thirds.
 */
function standOut(beatsS: readonly number[], senses: Senses, places: readonly number[]): number {
  const onBeat = strongest(beatsS, senses, [0]);
  const between = strongest(beatsS, senses, places);
  return (onBeat - between) / (onBeat + between + ALMOST_NOTHING);
}

function strongest(beatsS: readonly number[], senses: Senses, places: readonly number[]): number {
  return Math.max(...places.map((place) => mean(strokesAt(beatsS, senses, place))));
}

/**
 * A map can slip by half a beat for a while, often in a break. It slides there faster than people change
 * their tempo, or sounds start between its beats, unlike in the rest of the song. From 0 to 1.
 */
function consistency(beatsS: readonly number[], senses: Senses): number {
  const stretches: number[] = [];
  for (let from = 0; from === 0 || from + 8 < beatsS.length; from += 16)
    stretches.push(standOut(beatsS.slice(from, from + 17), senses, [1 / 2]));
  const worst = Math.min(...stretches) - quantile(stretches, 0.5);
  // The weights keep nearly all good maps of songs with known beats above 0.5, and half of the bad ones below.
  return Math.max(0, 1 - 2 * longestSlide(beatsS)) * (1 + 0.4 * worst);
}

/** Share of the beats on which more starts than at nearly all places before the next one. */
function shareOfHits(beatsS: readonly number[], senses: Senses): number {
  const between = [0.12, 0.2, 0.3, 0.4, 0.6, 0.7, 0.8, 0.88].map((place) =>
    strokesAt(beatsS, senses, place),
  );
  return mean(
    strokesAt(beatsS, senses, 0).map((stroke, i) =>
      between.filter((strokes) => strokes[i]! < stroke).length >= 6 ? 1 : 0,
    ),
  );
}

/** Beats are split in three when more starts at a third or two thirds than at a half or a quarter. */
function feelOf(beatsS: readonly number[], senses: Senses): Feel {
  const inThree = strongest(beatsS, senses, [1 / 3, 2 / 3]);
  const inTwo = strongest(beatsS, senses, [1 / 4, 1 / 2, 3 / 4]);
  return inThree > 0.15 * strongest(beatsS, senses, [0]) && inThree > 3 * inTwo
    ? 'triplet'
    : 'straight';
}

/**
 * A clear pulse repeats and has sounds on its beats. Noise, speech and free playing have neither: on
 * them the first factor stays below 0.4. The second is 0 when the off-beats could as well be the beats.
 */
function confidenceOf(support: number, hits: number, onBeat: number): number {
  const evidence = 10 * (hits - 0.7) + 1.5 * Math.log(Math.max(0.01, support) / 0.12);
  return Math.sqrt(Math.max(0, 2 * onBeat - 1)) / (1 + Math.exp(-evidence));
}
