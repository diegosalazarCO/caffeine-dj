import { beatAt, timeOfBeat, type Deck } from '../deck.ts';
import { valueAtIndex } from '../lib/series.ts';
import type { Mix } from '../plan.ts';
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

/** Our own drums leave the tempo of the live track behind, and with it the beats that are heard. */
function heardInBridge({ startS, beatTimesS }: Mix, live: Deck, beat: number): number {
  const passed = beat - Math.round(beatAt(live, startS));
  if (passed <= 0) return timeOfBeat(live, beat);
  const [almost, end] = beatTimesS.slice(-2) as [number, number];
  const over = passed - (beatTimesS.length - 1);
  return over > 0 ? end + over * (end - almost) : valueAtIndex(beatTimesS, passed);
}

function heardAt(state: OnAir, deck: Deck, beat: number): number {
  if ('mix' in state && state.mix.plan.drums && deck === state.live)
    return heardInBridge(state.mix, deck, beat);
  if (state.phase !== 'HOLD_LOOP') return timeOfBeat(deck, beat);
  const { beatsPerBar } = deck.analysis.grid;
  const [start, end] = [state.loop.startBar * beatsPerBar, state.loop.endBar * beatsPerBar];
  const laps = Math.max(0, Math.ceil((beat - end) / (end - start)));
  const lapS = timeOfBeat(deck, end) - timeOfBeat(deck, start);
  return timeOfBeat(deck, beat - laps * (end - start)) + laps * lapS;
}
