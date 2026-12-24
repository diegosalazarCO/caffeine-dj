import { aloneBeatsS, barsWith, bridge, BRIDGE_BEATS_PER_BAR } from './bridge.ts';
import {
  beatAt,
  timeOfBeat,
  type BarLine,
  type Deck,
  type DeckId,
  type Handover,
  type Segment,
} from './deck.ts';
import { dipOf } from './foresight.ts';
import { genreOf, type Genre } from './genre.ts';
import {
  averageBpm,
  clearBars,
  landingBar,
  LINE_BARS,
  PHRASE_BARS,
  sourceAtBeat,
  usableCue,
  wholeBars,
} from './grid.ts';
import { keysClash, rootOf } from './key.ts';
import { trimDb } from './loudness.ts';
import type { CutStyle, DeckStart, FadeStyle, Mix, MixStyle, OverlapStyle, Plan } from './plan.ts';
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
const isLong = (preset: Preset | MixStyle) =>
  preset === 'auto' || preset === 'blend' || preset === 'relay';

/** Where the music would sink further than this, the DJ looks for something else. */
const DEEPEST_LU = -2;

/** Longest automatic mix for this pair. Clashing keys turn sour in a long one. */
export function automaticMixBars(
  preset: Preset | MixStyle,
  live: TrackAnalysis,
  next?: TrackAnalysis,
): 8 | 16 {
  return isLong(preset) && !keysClash(live.key, next?.key) ? 16 : 8;
}

/** Chooses the transition and works out every moment of it. */
export function planMix(live: Deck, next: LoadedTrack, request: MixRequest): PlannedMix {
  const { line, taste } = request;
  if (request.drop) return planCut(live, next, line, dropCut);
  if (!bothHaveBeats(live, next)) return planFade(live, next, line, FADES[taste.fade]);
  const inTurn = (styles: readonly MixStyle[]) => styles.map((style) => ({ ...request, style }));
  const choice =
    chooseMix(live, next, [inTurn(taste.mixes)]) ?? chooseMix(live, next, [inTurn(taste.reserve)]);
  return (
    choice?.planned ?? planCut(live, next, line, CUTS[taste.cut](live.analysis.grid.beatsPerBar))
  );
}

type Room = Pick<MixRequest, 'line' | 'maxBars'>;
/** A mix that the DJ thinks about. */
export interface Option extends Room {
  readonly style: MixStyle;
}

/**
 * The first option for which there is room and in which the music does not sink, or the one in which it sinks least. Null
 * when there is no room for any. The options come in rounds, best first, and the next round is only for when the music
 * would sink in all of the last one.
 */
export function chooseMix(
  live: Deck,
  next: LoadedTrack,
  rounds: readonly (readonly Option[])[],
): (Option & { readonly planned: PlannedMix }) | null {
  if (!bothHaveBeats(live, next)) return null;
  let least = null;
  let leastDipLu = -Infinity;
  for (const options of rounds) {
    for (const option of options) {
      const planned = planStyle(live, next, option, option.style);
      if (!planned) continue;
      // Nobody has worked out yet how loud our band is, or a song without levels. Of those, only the best is expected.
      const dipLu = dipOf(planned.mix, live, planned.arriving) ?? 0;
      if (dipLu >= DEEPEST_LU) return { ...option, planned };
      // Even one of which nothing can be said is better than a cut.
      if (!least || dipLu > leastDipLu) [least, leastDipLu] = [{ ...option, planned }, dipLu];
    }
    if (!least) return null;
  }
  return least;
}

function planStyle(live: Deck, next: LoadedTrack, request: Room, style: MixStyle) {
  return style === 'bridge'
    ? planBridge(live, next, request)
    : planOverlap(live, next, request, style);
}

/** What the live track still has to do with a next one that needs no room in it. */
export function handover(live: Deck, next: LoadedTrack, { fade }: Taste): Handover {
  return { handoverS: bothHaveBeats(live, next) ? 0 : FADES[fade].beats, overBars: 0 };
}

/** In a bridge our own band joins in over the last bars of the live track. */
export function bridgeHandover(live: Deck): Handover {
  return { handoverS: 0, overBars: barsWith(live.analysis.grid.bpm) };
}

/** Bar of the next track where it comes in under the band, or null when the two cannot have a bridge. */
function bridgeEntry(live: Deck, next: LoadedTrack): number | null {
  if (!bothInFour(live, next) || !(genreOf(live.analysis) ?? genreOf(next.analysis))) return null;
  const under = barsWith(next.analysis.grid.bpm);
  const entryBar = Math.max(0, barBefore(next.analysis, under));
  return wholeBars(next.analysis) - entryBar < under + 2 * PHRASE_BARS ? null : entryBar;
}

function bothInFour(live: Deck, next: LoadedTrack): boolean {
  return [live, next].every(({ analysis }) => analysis.grid.beatsPerBar === BRIDGE_BEATS_PER_BAR);
}

function bothHaveBeats(live: Deck, next: LoadedTrack): boolean {
  return hasClearBeat(live.analysis) && hasClearBeat(next.analysis);
}

/** Both tracks together, or null when their beats, metres or lengths do not allow it. */
function planOverlap(
  live: Deck,
  next: LoadedTrack,
  { line, maxBars }: Room,
  style: OverlapStyle,
): PlannedMix | null {
  const { grid } = live.analysis;
  const { beatsPerBar } = grid;
  if (next.analysis.grid.beatsPerBar !== beatsPerBar) return null;

  const liveBeat = line.bar * beatsPerBar;
  for (const bars of [16, 8] as const) {
    if (bars > maxBars || line.bar + bars > clearBars(live.analysis)) continue;
    const beats = bars * beatsPerBar;
    const match = matchTempo(heardBpm(live, liveBeat, beats), bpmAtEntry(next.analysis, style));
    if (!match) continue;

    const { beatRatio } = match;
    const barsTogether = bars * beatRatio;
    const entryBar = entryBarFor(next.analysis, style, barsTogether);
    // The old treble leaves a relay after a quarter of it, so the next song has to be there.
    if (style === 'relay' && -entryBar > barsTogether / 4) continue;
    // Room for this mix, a phrase alone and an 8 or 16 bar mix out again.
    const barsNeeded = barsTogether + PHRASE_BARS + bars;
    if (wholeBars(next.analysis) - entryBar < barsNeeded) continue;

    const lateBeats = (Math.max(0, -entryBar) * beatsPerBar) / beatRatio;
    const segments = warpOnto(live, next.analysis.grid, {
      liveBeat: liveBeat + lateBeats,
      nextBeat: Math.max(0, entryBar) * beatsPerBar,
      beats: beats - lateBeats,
      beatRatio,
    });
    if (!segments) continue;
    const plan = OVERLAPS[style](bars, grid);
    return assemble(live, next, plan, liveBeatTimes(live, line, plan), {
      segments,
      entryBar: entryBar + barsTogether,
    });
  }
  return null;
}

/** Our own band between the two, or null when there is no room for it. The next track lands on T1. */
function planBridge(
  live: Deck,
  next: LoadedTrack,
  { line }: Pick<Room, 'line'>,
): PlannedMix | null {
  const [over, under] = [barsWith(live.analysis.grid.bpm), barsWith(next.analysis.grid.bpm)];
  const entryBar = bridgeEntry(live, next);
  if (entryBar === null || line.bar + over > clearBars(live.analysis)) return null;

  const { grid } = next.analysis;
  const [liveBeat, nextBeat] = [line.bar, entryBar].map((bar) => bar * BRIDGE_BEATS_PER_BAR) as [
    number,
    number,
  ];
  const beatTimesS = Array.from({ length: over * BRIDGE_BEATS_PER_BAR + 1 }, (_, beat) =>
    timeOfBeat(live, liveBeat + beat),
  );
  const fromBpm = heardBpm(live, liveBeat, over * BRIDGE_BEATS_PER_BAR);
  const toBpm = averageBpm(grid, nextBeat, nextBeat + under * BRIDGE_BEATS_PER_BAR);
  for (const beatS of aloneBeatsS(
    [fromBpm, toBpm],
    [over * BRIDGE_BEATS_PER_BAR, under * BRIDGE_BEATS_PER_BAR],
  ))
    beatTimesS.push(beatTimesS.at(-1)! + beatS);

  // From here on the band follows the next track, which plays at its own speed.
  const segment = { atS: beatTimesS.at(-1)!, sourceS: sourceAtBeat(grid, nextBeat), rate: 1 };
  for (let beat = 1; beat <= under * BRIDGE_BEATS_PER_BAR; beat++)
    beatTimesS.push(segment.atS + sourceAtBeat(grid, nextBeat + beat) - segment.sourceS);

  const genres = [genreOf(live.analysis), genreOf(next.analysis)] as const;
  const endOf = ({ key, grid }: TrackAnalysis, genre: Genre | null, bpm: number) => ({
    genre: genre ?? (genres[0] ?? genres[1])!,
    bpm,
    bars: barsWith(grid.bpm),
    root: rootOf(key),
    isTriplet: grid.feel === 'triplet',
  });
  const plan = bridge(
    endOf(live.analysis, genres[0], fromBpm),
    endOf(next.analysis, genres[1], toBpm),
  );
  return assemble(live, next, plan, beatTimesS, {
    segments: [segment],
    entryBar: entryBar + under,
  });
}

/** One track after the other. The next one starts on the downbeat where the live one ends. */
function planCut(live: Deck, next: LoadedTrack, line: BarLine, plan: Plan): PlannedMix {
  const { analysis } = next;
  const beatTimesS = liveBeatTimes(live, line, plan);
  const entryBar = barBefore(analysis, 0);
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
  const entryBar = mixInBar(analysis);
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

/**
 * Bar of the next track on T0. A style that builds up to something reaches the moment of the track on T1, and a long one
 * in its middle, where the two change places, or later. It is negative when the track has to start late for that.
 */
function entryBarFor(next: TrackAnalysis, style: OverlapStyle, barsTogether: number): number {
  const entryBar = isLong(style)
    ? Math.min(mixInBar(next), barBefore(next, barsTogether / 2))
    : barBefore(next, barsTogether);
  return Math.max(entryBar, LINE_BARS - barsTogether);
}

/** So many bars before the moment that a mix should lead to, or where the track is ready to come in if it has none. */
function barBefore(next: TrackAnalysis, bars: number): number {
  const landing = landingBar(next);
  return landing === undefined ? mixInBar(next) : landing - bars;
}

function mixInBar(next: TrackAnalysis): number {
  return usableCue(next, 'mixInBar') ?? 0;
}

function heardBpm(live: Deck, fromBeat: number, beats: number): number {
  return (beats * 60) / (timeOfBeat(live, fromBeat + beats) - timeOfBeat(live, fromBeat));
}

/** Tempo of the phrase in which the next track comes in, which a human band may play faster or slower. */
function bpmAtEntry(next: TrackAnalysis, style: OverlapStyle): number {
  const first = Math.max(0, entryBarFor(next, style, PHRASE_BARS)) * next.grid.beatsPerBar;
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
