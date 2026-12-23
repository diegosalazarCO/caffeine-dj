import { beatAt, timeOfBeat, type Deck } from '../deck.ts';
import type { Feel } from '../track.ts';
import type { OnAir } from './state.ts';

/** A line the effects can snap to. */
export interface BeatLine {
  readonly timeS: number;
  /** Audio time of a beat this many beats after the line. */
  readonly after: (beats: number) => number;
  /** Of the track that leads there. */
  readonly feel: Feel;
}

/**
 * First line of so many beats, or first downbeat, heard at or after a time. It follows a hold loop
 * round, and crosses over to the next track where a mix ends.
 */
export function nextBeatLine(state: OnAir, notBeforeS: number, every: number | 'bar'): BeatLine {
  const line = lineOn(state, state.live, notBeforeS, every);
  if (!('mix' in state) || line.timeS < state.mix.endS - 1e-6) return line;
  return lineOn(state, state.arriving, Math.max(notBeforeS, state.mix.endS), every);
}

function lineOn(state: OnAir, deck: Deck, notBeforeS: number, every: number | 'bar'): BeatLine {
  const { beatsPerBar, feel } = deck.analysis.grid;
  const everyBeats = every === 'bar' ? beatsPerBar : every;
  // Past the end of a hold loop a drummer's beats are not the ones that will be heard, so this is a guess.
  let line = Math.ceil(beatAt(deck, notBeforeS) / everyBeats - 1e-6) * everyBeats;
  while (heardAt(state, deck, line - everyBeats) >= notBeforeS - 1e-6) line -= everyBeats;
  while (heardAt(state, deck, line) < notBeforeS - 1e-6) line += everyBeats;
  const first = line;
  return {
    timeS: heardAt(state, deck, first),
    after: (beats) => heardAt(state, deck, first + beats),
    feel,
  };
}

function heardAt(state: OnAir, deck: Deck, beat: number): number {
  if (state.phase !== 'HOLD_LOOP') return timeOfBeat(deck, beat);
  const { beatsPerBar } = deck.analysis.grid;
  const [start, end] = [state.loop.startBar * beatsPerBar, state.loop.endBar * beatsPerBar];
  const laps = Math.max(0, Math.ceil((beat - end) / (end - start)));
  const lapS = timeOfBeat(deck, end) - timeOfBeat(deck, start);
  return timeOfBeat(deck, beat - laps * (end - start)) + laps * lapS;
}
