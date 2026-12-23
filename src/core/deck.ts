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
  const { analysis, entryBar } = deck;
  const last = Math.floor((wholeBars(analysis) - mixBars) / PHRASE_BARS) * PHRASE_BARS;
  const cue = analysis.cues?.mixOutBar ?? last;
  const solo = Math.ceil((entryBar + maxSoloBars) / PHRASE_BARS) * PHRASE_BARS;
  // A cue the track has passed when it comes in, or almost, would end it as soon as it starts.
  const bar = Math.min(last, solo, cue >= entryBar + PHRASE_BARS ? cue : last);
  // The track should stand alone for a phrase. A shorter mix can start later.
  if (bar < entryBar + PHRASE_BARS && mixBars === 16) return automaticBar(deck, 8, maxSoloBars);
  return Math.max(0, bar);
}
