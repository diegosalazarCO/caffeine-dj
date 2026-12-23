import { beatAtSource, PHRASE_BARS, sourceAtBeat, wholeBars } from './grid.ts';
import type { TrackAnalysis } from './track.ts';

/** The two physical decks. Which one is live swaps with every mix. */
export type DeckId = 'A' | 'B';

/** From audio time `atS` on, source second `sourceS` is heard and moves at `rate` source seconds per second. */
export interface Segment {
  readonly atS: number;
  readonly sourceS: number;
  readonly rate: number;
}

export interface Deck {
  readonly id: DeckId;
  readonly analysis: TrackAnalysis;
  /** In order of time. The last may lie in the future: a tempo change that is already queued. */
  readonly segments: readonly [Segment, ...Segment[]];
  /** Bar at which this track stood alone for the first time. */
  readonly entryBar: number;
}

/**
 * When a song leaves for one that it cannot overlap: almost at its end, or at its mix-out cue, where it
 * has cooled down.
 */
export type Leaving = 'end' | 'cooldown';

/** A bar line and the audio time at which it is heard. */
export interface BarLine {
  readonly bar: number;
  readonly timeS: number;
}

export function lastSegment({ segments }: Deck): Segment {
  return segments.at(-1)!;
}

/** Second in the file that is heard at an audio time. */
export function sourceAt({ segments }: Pick<Deck, 'segments'>, timeS: number): number {
  const segment = segments.findLast(({ atS }) => atS <= timeS) ?? segments[0];
  return segment.sourceS + (timeS - segment.atS) * segment.rate;
}

export function beatAt(deck: Deck, timeS: number): number {
  return beatAtSource(deck.analysis.grid, sourceAt(deck, timeS));
}

/** Audio time at which a beat of this deck's track is heard. */
export function timeOfBeat(deck: Deck, beat: number): number {
  const source = sourceAtBeat(deck.analysis.grid, beat);
  const segment = deck.segments.findLast(({ sourceS }) => sourceS <= source) ?? deck.segments[0];
  return segment.atS + (source - segment.sourceS) / segment.rate;
}

export function timeOfBar(deck: Deck, bar: number): number {
  return timeOfBeat(deck, bar * deck.analysis.grid.beatsPerBar);
}

/** First bar line, counting every `everyBars` from the first downbeat, heard at or after a time. */
export function nextLine(deck: Deck, notBeforeS: number, everyBars: number): BarLine {
  const lines = beatAt(deck, notBeforeS) / (everyBars * deck.analysis.grid.beatsPerBar);
  // The tolerance keeps a line that falls exactly on `notBeforeS`.
  const bar = Math.max(0, Math.ceil(lines - 1e-6)) * everyBars;
  return { bar, timeS: timeOfBar(deck, bar) };
}

/**
 * Bar where the live track should hand over by itself: the last phrase line that leaves room for the
 * mix, or earlier at its mix-out cue or after `maxSoloBars` alone.
 */
export function automaticBar(deck: Deck, mixBars: 8 | 16, maxSoloBars: number): number {
  const last = Math.floor((wholeBars(deck.analysis) - mixBars) / PHRASE_BARS) * PHRASE_BARS;
  const bar = Math.min(last, soloLimit(deck, maxSoloBars), mixOutCue(deck));
  // The track should stand alone for a phrase. A shorter mix can start later.
  if (bar < deck.entryBar + PHRASE_BARS && mixBars === 16)
    return automaticBar(deck, 8, maxSoloBars);
  return Math.max(0, bar);
}

/**
 * Bar where the live track should hand over to one that it cannot overlap: the last that leaves room for
 * its handover, or earlier after `maxSoloBars` alone, or where it has cooled down.
 */
export function finalBar(
  deck: Deck,
  { leaving, maxSoloBars, handoverS, overBars }: FinalBarOptions,
): number {
  const bars = wholeBars(deck.analysis);
  const latestS = timeOfBar(deck, bars) - handoverS;
  let last = bars - 1;
  while (last > 0 && timeOfBar(deck, last) > latestS) last--;
  const cue = leaving === 'cooldown' ? mixOutCue(deck) - overBars : Infinity;
  return Math.max(0, Math.min(last, soloLimit(deck, maxSoloBars), cue));
}

/** What a track still has to do with the next one before it is silent. */
export interface Handover {
  /** How long it takes, if that is more than the one bar of a cut. */
  readonly handoverS: number;
  /** For so many bars something plays over it. It should not have cooled down before they are over. */
  readonly overBars: number;
}

export interface FinalBarOptions extends Handover {
  readonly leaving: Leaving;
  readonly maxSoloBars: number;
}

function soloLimit({ entryBar }: Deck, maxSoloBars: number): number {
  return Math.ceil((entryBar + maxSoloBars) / PHRASE_BARS) * PHRASE_BARS;
}

/** A cue the track has passed when it comes in, or almost, would end it as soon as it starts. */
function mixOutCue({ analysis, entryBar }: Deck): number {
  const cue = analysis.cues?.mixOutBar ?? Infinity;
  return cue >= entryBar + PHRASE_BARS ? cue : Infinity;
}
