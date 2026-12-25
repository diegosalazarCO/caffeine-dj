// Hears a mix before it is played: how loud it will be, worked out from the loudness of both songs bar by bar.
import { beatAt, timeOfBar, type Deck } from './deck.ts';
import { dbToPower, powerToDb } from './lib/decibels.ts';
import { indexOfValue, valueAtIndex } from './lib/series.ts';
import { movingMean } from './lib/signal.ts';
import { quantile } from './lib/stats.ts';
import { trimDb } from './loudness.ts';
import { laneAt, type Lane, type Mix } from './plan.ts';
import type { Band, TrackAnalysis } from './track.ts';

const STEP_S = 0.25;
/** Loudness is what is heard within 3 seconds, so this much on either side of a moment. */
const REACH_S = 1.5;
/** How much of each song alone the mix is compared with. */
const ALONE_S = 16;
/** Most of what a loudness meter hears in the low band lies around here. It says how much a high-pass takes. */
const BASS_HZ = 90;

type Powers = Readonly<Record<Band, number>>;
/** Where every control of a strip is at one moment. */
type Controls = (lane: Lane) => number;

const SILENCE: Powers = { low: 0, mid: 0, high: 0 };

/**
 * How far the music sinks in a mix, in LU: its quietest 3 seconds against the quieter one of the two songs around it. 0 if
 * it never does. Undefined for songs whose bars nobody has measured, and for a mix that is not beat on beat.
 */
export function dipOf(mix: Mix, live: Deck, next: Deck): number | undefined {
  const songs = [powersOf(live.analysis), powersOf(next.analysis)] as const;
  if (!mix.plan.beatMatched || !songs[0] || !songs[1]) return undefined;

  const { startS, endS } = mix;
  const firstS = startS - ALONE_S - 2 * REACH_S;
  const stepAt = (timeS: number) => Math.round((timeS - firstS) / STEP_S);
  const timesS = Array.from(
    { length: stepAt(endS + ALONE_S + 2 * REACH_S) },
    (_, step) => firstS + (step + 0.5) * STEP_S,
  );
  const heard = powerAt(timesS, mix, [live, songs[0]], [next, songs[1]]);
  const loudness = movingMean(heard, Math.round(REACH_S / STEP_S));
  const between = (fromS: number, toS: number) => loudness.slice(stepAt(fromS), stepAt(toS));
  // Nobody knows how loud the live song was before its first bar, and that is no silence.
  const knownS = Math.min(timeOfBar(live, 0) + REACH_S, startS - REACH_S - STEP_S);
  const alone = [
    between(Math.max(knownS, startS - REACH_S - ALONE_S), startS - REACH_S),
    between(endS + REACH_S, endS + REACH_S + ALONE_S),
  ].map((song) => quantile(song, 0.5));
  const quietest = Math.min(...between(startS - REACH_S / 3, endS + REACH_S / 3));
  return Math.min(0, powerToDb(quietest / Math.min(...alone)));
}

type Song = readonly [deck: Deck, bars: readonly Powers[]];

/** What both strips and the echo of the first one give out at each of these moments, one step apart. */
function powerAt(timesS: readonly number[], mix: Mix, live: Song, next: Song): Float64Array {
  const { plan, beatTimesS, incoming } = mix;
  const barOf = ([deck, bars]: Song, timeS: number) =>
    bars[Math.floor(beatAt(deck, timeS) / deck.analysis.grid.beatsPerBar)] ?? SILENCE;
  // A roll repeats the bar in which it began.
  const rollBeat = plan.outgoing.roll?.find(([, length]) => length > 0)?.[0] ?? plan.beats;
  const frozenS = valueAtIndex(beatTimesS, rollBeat);
  const echoSteps = Math.round(mix.echoS / STEP_S);
  const inEcho: number[] = [];
  return Float64Array.from(timesS, (timeS, step) => {
    const beat = indexOfValue(beatTimesS, timeS);
    const outgoing: Controls = (lane) => laneAt(plan, 'outgoing', lane, beat);
    const old = barOf(live, Math.min(timeS, frozenS));
    const repeats = inEcho[step - echoSteps] ?? 0;
    inEcho.push(sentToEcho(outgoing, old) + outgoing('echoFb') ** 2 * repeats);
    const heard = throughStrip(outgoing, old) + repeats;
    if (timeS < incoming.segments[0]!.atS) return heard;
    return heard + throughStrip((lane) => laneAt(plan, 'incoming', lane, beat), barOf(next, timeS));
  });
}

/** Every bar of a song, as loud as it comes out of the trim of its deck. */
export function powersOf(analysis: TrackAnalysis): readonly Powers[] | undefined {
  const { levels, integratedLufs } = analysis;
  const trimmed = (db: number) => dbToPower(db + integratedLufs + trimDb(analysis));
  return levels?.low.map((low, bar) => ({
    low: trimmed(low),
    mid: trimmed(levels.mid[bar]!),
    high: trimmed(levels.high[bar]!),
  }));
}

/** All of a bar, as a loudness meter hears it. */
export const powerOf = ({ low, mid, high }: Powers): number => low + mid + high;

/** What is left of a bar after the isolator, the high-pass, the flanger and the fader. */
function throughStrip(controls: Controls, { low, mid, high }: Powers): number {
  const bass = low / (1 + (controls('hpf') / BASS_HZ) ** 4);
  const bands =
    bass * dbToPower(controls('low')) +
    mid * dbToPower(controls('mid')) +
    high * dbToPower(controls('high'));
  // The flanger adds a copy that hears itself again.
  const flanger = 1 + controls('flDepth') ** 2 / (1 - controls('flFb') ** 2);
  return bands * flanger * controls('fader') ** 2;
}

const sentToEcho = (controls: Controls, { low, mid, high }: Powers) =>
  low * controls('lowEcho') ** 2 +
  mid * controls('midEcho') ** 2 +
  high * controls('highEcho') ** 2;
