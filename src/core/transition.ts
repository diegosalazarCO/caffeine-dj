import { timeOfBeat, type BarLine, type Deck, type DeckId, type Segment } from './deck.ts';
import { averageBpm, PHRASE_BARS, sourceAtBeat, wholeBars } from './grid.ts';
import { keysClash } from './key.ts';
import { trimDb } from './loudness.ts';
import type { DeckStart, Mix, Plan } from './plan.ts';
import { blend, brakeCut, dropCut, glitch, safeFade, SAFE_FADE_ENTRY_S, sweep } from './plans.ts';
import { matchTempo } from './tempo.ts';
import { hasClearBeat, type BeatGrid, type TrackAnalysis } from './track.ts';
import { warpOnto } from './warp.ts';

/** The listener's choice of style. */
export type Preset = 'blend' | 'sweep' | 'glitch';

/** A track that is decoded and waiting on a deck. */
export interface LoadedTrack {
  readonly deck: DeckId;
  readonly analysis: TrackAnalysis;
}

export interface MixRequest {
  /** T0. */
  readonly line: BarLine;
  readonly preset: Preset;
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

/** Longest automatic mix for this pair. Clashing keys turn sour in a long blend. */
export function automaticMixBars(preset: Preset, live: TrackAnalysis, next?: TrackAnalysis) {
  return preset === 'blend' && !keysClash(live.key, next?.key) ? 16 : 8;
}

/** Chooses the transition and works out every moment of it. */
export function planMix(live: Deck, next: LoadedTrack, request: MixRequest): PlannedMix {
  const { line } = request;
  const { beatsPerBar } = live.analysis.grid;
  if (request.drop) return planCut(live, next, line, dropCut);
  if (!bothHaveBeats(live, next)) return planFade(live, next, line);
  return planOverlap(live, next, request) ?? planCut(live, next, line, brakeCut(beatsPerBar));
}

/** Whether both tracks can be heard together from this line on. */
export function canOverlap(live: Deck, next: LoadedTrack, request: MixRequest): boolean {
  return bothHaveBeats(live, next) && planOverlap(live, next, request) !== null;
}

/** How long it takes to leave for a track that cannot overlap, if that is more than the one bar of a cut. */
export function handoverS(live: Deck, next: LoadedTrack): number {
  return bothHaveBeats(live, next) ? 0 : safeFade.beats;
}

function bothHaveBeats(live: Deck, next: LoadedTrack): boolean {
  return hasClearBeat(live.analysis) && hasClearBeat(next.analysis);
}

/** Both tracks together, or null when their beats, metres or lengths do not allow it. */
function planOverlap(
  live: Deck,
  next: LoadedTrack,
  { line, preset, maxBars }: MixRequest,
): PlannedMix | null {
  const { grid } = live.analysis;
  const { beatsPerBar } = grid;
  if (next.analysis.grid.beatsPerBar !== beatsPerBar) return null;

  const liveBeat = line.bar * beatsPerBar;
  for (const bars of [16, 8] as const) {
    if (bars > maxBars || line.bar + bars > wholeBars(live.analysis)) continue;
    const beats = bars * beatsPerBar;
    const match = matchTempo(heardBpm(live, liveBeat, beats), bpmAtEntry(next.analysis, preset));
    if (!match) continue;

    const { beatRatio } = match;
    const barsTogether = bars * beatRatio;
    const entryBar = entryBarFor(next.analysis, preset, barsTogether);
    // Room for this mix, a phrase alone and an 8 or 16 bar mix out again.
    const barsNeeded = barsTogether + PHRASE_BARS + bars;
    if (wholeBars(next.analysis) - entryBar < barsNeeded) continue;

    const nextBeat = entryBar * beatsPerBar;
    const segments = warpOnto(live, next.analysis.grid, { liveBeat, nextBeat, beats, beatRatio });
    if (!segments) continue;
    const plan = presetPlan(preset, bars, grid);
    return assemble(live, next, plan, liveBeatTimes(live, line, plan), {
      segments,
      entryBar: entryBar + barsTogether,
    });
  }
  return null;
}

function presetPlan(preset: Preset, bars: 8 | 16, { beatsPerBar, feel }: BeatGrid): Plan {
  switch (preset) {
    case 'blend':
      return blend(bars, beatsPerBar);
    case 'sweep':
      return sweep(bars, beatsPerBar);
    case 'glitch':
      return glitch(bars, beatsPerBar, feel);
  }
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

function planFade(live: Deck, next: LoadedTrack, line: BarLine): PlannedMix {
  const { analysis } = next;
  const entryBar = usableCue(analysis, 'mixInBar') ?? 0;
  const segment = {
    atS: line.timeS + SAFE_FADE_ENTRY_S,
    sourceS: sourceAtBeat(analysis.grid, entryBar * analysis.grid.beatsPerBar),
    rate: 1,
  };
  const beatTimesS = Array.from({ length: safeFade.beats + 1 }, (_, second) => line.timeS + second);
  return assemble(live, next, safeFade, beatTimesS, { segments: [segment], entryBar });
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
      outgoing: live.id,
      incoming: deckStart(next, arrival.segments),
    },
    arriving: { id: deck, analysis, segments: [first!, ...later], entryBar: arrival.entryBar },
  };
}

function liveBeatTimes(live: Deck, line: BarLine, { beats }: Plan): number[] {
  const first = line.bar * live.analysis.grid.beatsPerBar;
  return Array.from({ length: beats + 1 }, (_, beat) => timeOfBeat(live, first + beat));
}

/** Where the next track comes in. Sweep and Glitch place its drop on T1. */
function entryBarFor(next: TrackAnalysis, preset: Preset, barsTogether: number): number {
  const drop = usableCue(next, 'dropBar');
  if (preset !== 'blend' && drop !== undefined) return Math.max(0, drop - barsTogether);
  return usableCue(next, 'mixInBar') ?? 0;
}

/** A cue, unless it leaves less than two phrases of music. */
function usableCue(next: TrackAnalysis, name: 'mixInBar' | 'dropBar'): number | undefined {
  const bar = next.cues?.[name];
  return bar !== undefined && wholeBars(next) - bar >= 2 * PHRASE_BARS ? bar : undefined;
}

function heardBpm(live: Deck, fromBeat: number, beats: number): number {
  return (beats * 60) / (timeOfBeat(live, fromBeat + beats) - timeOfBeat(live, fromBeat));
}

/** Tempo of the phrase in which the next track comes in, which a human band may play faster or slower. */
function bpmAtEntry(next: TrackAnalysis, preset: Preset): number {
  const first = entryBarFor(next, preset, PHRASE_BARS) * next.grid.beatsPerBar;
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
