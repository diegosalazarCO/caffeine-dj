import { beatAt, timeOfBeat, type BarLine, type Deck, type DeckId, type Segment } from './deck.ts';
import { averageBpm, PHRASE_BARS, sourceAtBeat, usableCue, wholeBars } from './grid.ts';
import { keysClash } from './key.ts';
import { trimDb } from './loudness.ts';
import type { CutStyle, DeckStart, FadeStyle, Mix, OverlapStyle, Plan } from './plan.ts';
import {
  blend,
  brakeCut,
  dropCut,
  echo,
  ECHO_BEATS,
  echoCut,
  echoFade,
  FADE_ENTRY_S,
  glitch,
  relay,
  safeFade,
  sinkFade,
  sweep,
} from './plans.ts';
import type { Preset, Taste } from './style.ts';
import { matchTempo } from './tempo.ts';
import { hasClearBeat, type BeatGrid, type BeatsPerBar, type TrackAnalysis } from './track.ts';
import { warpOnto } from './warp.ts';

export type { Preset };

/** A track that is decoded and waiting on a deck. */
export interface LoadedTrack {
  readonly deck: DeckId;
  readonly analysis: TrackAnalysis;
}

export interface MixRequest {
  /** T0. */
  readonly line: BarLine;
  readonly taste: Taste;
  /** Longest mix wanted. It gets shorter when either track has too little music left. */
  readonly maxBars: 8 | 16;
  /** Swap the tracks at once: Build was released with Mix Next pending. */
  readonly drop?: boolean;
}

export interface PlannedMix {
  readonly mix: Mix;
  /** The next track's deck, for when it becomes the live one. */
  readonly arriving: Deck;
}

const OVERLAPS: Readonly<Record<OverlapStyle, (bars: 8 | 16, grid: BeatGrid) => Plan>> = {
  blend: (bars, { beatsPerBar }) => blend(bars, beatsPerBar),
  relay: (bars, { beatsPerBar }) => relay(bars, beatsPerBar),
  echo: (bars, { beatsPerBar }) => echo(bars, beatsPerBar),
  sweep: (bars, { beatsPerBar }) => sweep(bars, beatsPerBar),
  glitch: (bars, { beatsPerBar, feel }) => glitch(bars, beatsPerBar, feel),
};
const CUTS: Readonly<Record<CutStyle, (beatsPerBar: BeatsPerBar) => Plan>> = { brakeCut, echoCut };
const FADES: Readonly<Record<FadeStyle, Plan>> = { safeFade, echoFade, sinkFade };

/** The styles that take their time. The others build up to the next song's drop, and would lose their tension. */
const isLong = (preset: Preset) => preset === 'auto' || preset === 'blend' || preset === 'relay';

/** Longest automatic mix for this pair. Clashing keys turn sour in a long one. */
export function automaticMixBars(preset: Preset, live: TrackAnalysis, next?: TrackAnalysis) {
  return isLong(preset) && !keysClash(live.key, next?.key) ? 16 : 8;
}

/** Chooses the transition and works out every moment of it. */
export function planMix(live: Deck, next: LoadedTrack, request: MixRequest): PlannedMix {
  const { line, taste } = request;
  if (request.drop) return planCut(live, next, line, dropCut);
  if (!bothHaveBeats(live, next)) return planFade(live, next, line, FADES[taste.fade]);
  for (const style of taste.overlaps) {
    const overlap = planOverlap(live, next, request, style);
    if (overlap) return overlap;
  }
  return planCut(live, next, line, CUTS[taste.cut](live.analysis.grid.beatsPerBar));
}

/** Whether both tracks can be heard together from this line on, in this style. */
export function canOverlap(
  live: Deck,
  next: LoadedTrack,
  request: Pick<MixRequest, 'line' | 'maxBars'>,
  style: OverlapStyle,
): boolean {
  return bothHaveBeats(live, next) && planOverlap(live, next, request, style) !== null;
}

/** How long it takes to leave for a track that cannot overlap, if that is more than the one bar of a cut. */
export function handoverS(live: Deck, next: LoadedTrack, { fade }: Taste): number {
  return bothHaveBeats(live, next) ? 0 : FADES[fade].beats;
}

function bothHaveBeats(live: Deck, next: LoadedTrack): boolean {
  return hasClearBeat(live.analysis) && hasClearBeat(next.analysis);
}

/** Both tracks together, or null when their beats, metres or lengths do not allow it. */
function planOverlap(
  live: Deck,
  next: LoadedTrack,
  { line, maxBars }: Pick<MixRequest, 'line' | 'maxBars'>,
  style: OverlapStyle,
): PlannedMix | null {
  const { grid } = live.analysis;
  const { beatsPerBar } = grid;
  if (next.analysis.grid.beatsPerBar !== beatsPerBar) return null;

  const liveBeat = line.bar * beatsPerBar;
  for (const bars of [16, 8] as const) {
    if (bars > maxBars || line.bar + bars > wholeBars(live.analysis)) continue;
    const beats = bars * beatsPerBar;
    const match = matchTempo(heardBpm(live, liveBeat, beats), bpmAtEntry(next.analysis, style));
    if (!match) continue;

    const { beatRatio } = match;
    const barsTogether = bars * beatRatio;
    const entryBar = entryBarFor(next.analysis, style, barsTogether);
    // Room for this mix, a phrase alone and an 8 or 16 bar mix out again.
    const barsNeeded = barsTogether + PHRASE_BARS + bars;
    if (wholeBars(next.analysis) - entryBar < barsNeeded) continue;

    const nextBeat = entryBar * beatsPerBar;
    const segments = warpOnto(live, next.analysis.grid, { liveBeat, nextBeat, beats, beatRatio });
    if (!segments) continue;
    const plan = OVERLAPS[style](bars, grid);
    return assemble(live, next, plan, liveBeatTimes(live, line, plan), {
      segments,
      entryBar: entryBar + barsTogether,
    });
  }
  return null;
}

/** One track after the other. The next one starts on the downbeat where the live one ends. */
function planCut(live: Deck, next: LoadedTrack, line: BarLine, plan: Plan): PlannedMix {
  const { analysis } = next;
  const beatTimesS = liveBeatTimes(live, line, plan);
  const entryBar = usableCue(analysis, 'dropBar') ?? usableCue(analysis, 'mixInBar') ?? 0;
  const segment = {
    atS: beatTimesS.at(-1)!,
    sourceS: sourceAtBeat(analysis.grid, entryBar * analysis.grid.beatsPerBar),
    // After a tape stop there is no tempo left to keep. A drop lands in the tempo of its build.
    rate: plan === dropCut ? dropRate(live, analysis, line, entryBar) : 1,
  };
  return assemble(live, next, plan, beatTimesS, { segments: [segment], entryBar });
}

function planFade(live: Deck, next: LoadedTrack, line: BarLine, plan: Plan): PlannedMix {
  const { analysis } = next;
  const entryBar = usableCue(analysis, 'mixInBar') ?? 0;
  const segment = {
    atS: line.timeS + FADE_ENTRY_S,
    sourceS: sourceAtBeat(analysis.grid, entryBar * analysis.grid.beatsPerBar),
    rate: 1,
  };
  const beatTimesS = Array.from({ length: plan.beats + 1 }, (_, second) => line.timeS + second);
  return assemble(live, next, plan, beatTimesS, { segments: [segment], entryBar });
}

export function deckStart(
  { deck, analysis }: LoadedTrack,
  segments: readonly Segment[],
): DeckStart {
  return { deck, trimDb: trimDb(analysis), bpm: analysis.grid.bpm, segments };
}

function assemble(
  live: Deck,
  next: LoadedTrack,
  plan: Plan,
  beatTimesS: readonly number[],
  arrival: { segments: readonly Segment[]; entryBar: number },
): PlannedMix {
  const { deck, analysis } = next;
  const [first, ...later] = arrival.segments;
  return {
    mix: {
      plan,
      startS: beatTimesS[0]!,
      endS: beatTimesS.at(-1)!,
      beatTimesS,
      echoS: echoS(live, beatTimesS[0]!),
      outgoing: live.id,
      incoming: deckStart(next, arrival.segments),
    },
    arriving: { id: deck, analysis, segments: [first!, ...later], entryBar: arrival.entryBar },
  };
}

/** Seconds between two repeats of the echo of a track, in the tempo that is heard from a moment on. */
export function echoS(deck: Deck, fromS: number): number {
  const beat = beatAt(deck, fromS);
  const { beatsPerBar, feel } = deck.analysis.grid;
  return (ECHO_BEATS[feel] * 60) / heardBpm(deck, beat, PHRASE_BARS * beatsPerBar);
}

function liveBeatTimes(live: Deck, line: BarLine, { beats }: Plan): number[] {
  const first = line.bar * live.analysis.grid.beatsPerBar;
  return Array.from({ length: beats + 1 }, (_, beat) => timeOfBeat(live, first + beat));
}

/** Where the next track comes in. A style that builds up to something places its drop on T1. */
function entryBarFor(next: TrackAnalysis, style: OverlapStyle, barsTogether: number): number {
  const drop = usableCue(next, 'dropBar');
  if (!isLong(style) && drop !== undefined) return Math.max(0, drop - barsTogether);
  return usableCue(next, 'mixInBar') ?? 0;
}

function heardBpm(live: Deck, fromBeat: number, beats: number): number {
  return (beats * 60) / (timeOfBeat(live, fromBeat + beats) - timeOfBeat(live, fromBeat));
}

/** Tempo of the phrase in which the next track comes in, which a human band may play faster or slower. */
function bpmAtEntry(next: TrackAnalysis, style: OverlapStyle): number {
  const first = entryBarFor(next, style, PHRASE_BARS) * next.grid.beatsPerBar;
  return averageBpm(next.grid, first, first + PHRASE_BARS * next.grid.beatsPerBar);
}

function dropRate(live: Deck, next: TrackAnalysis, line: BarLine, entryBar: number): number {
  if (!hasClearBeat(live.analysis) || !hasClearBeat(next)) return 1;
  const { beatsPerBar } = live.analysis.grid;
  const firstBeat = entryBar * next.grid.beatsPerBar;
  const match = matchTempo(
    heardBpm(live, line.bar * beatsPerBar, beatsPerBar),
    averageBpm(next.grid, firstBeat, firstBeat + PHRASE_BARS * next.grid.beatsPerBar),
  );
  return match?.rate ?? 1;
}
