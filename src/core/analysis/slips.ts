// A machine keeps its tempo to the end of a song, but not always its place. An edit takes out a part of a beat, a loop
// lies a little beside the others, or the tempo is a hair off. From there on, a perfect grid is late on every beat.
import { bestPath, highest } from '../lib/path.ts';
import { valueAtIndex } from '../lib/series.ts';
import { quantile } from '../lib/stats.ts';
import { PER_S, pileUp } from './attacks.ts';
import { BEFORE_FILE_S, extend, type Pulse } from './pulse.ts';

/** Beats that are placed together. */
const GROUP = 4;
/** From one place in the beat to the next, in values of the curve: 2 ms. */
const STEP = 2;
/**
 * What another place has to be worth, where a group of beats that fits perfectly is worth 1: at once, or for every 2 ms
 * of a gradual change. And what all changes together have to gain over a grid that stays.
 */
const PRICES = { jump: 4, step: 0.06 };
const GAIN = 4;
/** The strokes of the whole song are blurred by its slips, and get sharper each time. */
const ROUNDS = 3;
/** Nobody hears less than this, or what is over after a few bars. */
const HEARD_S = 0.008;
const HEARD_GROUPS = 4;
/** How far the usual stroke may lie from the grid, and from where on it is worth moving it. */
const REACH_S = 0.05;
const WORTH_MOVING_S = 0.005;

/**
 * Moves a pulse of fixed tempo to where the song has its strokes. Every group of beats is compared with what the song
 * usually plays around a beat, off-beats and all. So a jump by half a beat can
 * often be told from hats that play on alone, but not when both parts of the song weigh the same.
 */
export function ontoStrokes(pulse: Pulse, strokes: Float32Array, endS: number): Pulse {
  const { beatsS: gridS, fixed } = pulse;
  if (!fixed) return pulse;
  const home = Math.round((30 / fixed.bpm) * (PER_S / STEP));
  const groups = Array.from({ length: Math.ceil(gridS.length / GROUP) }, (_, group) =>
    aroundBeats(strokes, gridS.slice(group * GROUP, (group + 1) * GROUP), home),
  );
  const places = placesOf(groups, home);
  const offsS = places.map((place) => ((place - home) * STEP) / PER_S);
  const middle = (GROUP - 1) / 2;
  const movedS = gridS.map((atS, beat) => atS + valueAtIndex(offsS, (beat - middle) / GROUP));
  const all = movedS.map(() => 1);
  const { offsetS } = pileUp(strokes, movedS, all, REACH_S);
  const slips = places.some((place) => place !== places[0]);
  if (!slips && Math.abs(offsS[0]! + offsetS) < WORTH_MOVING_S) return pulse;
  const inFileS = movedS.map((atS) => atS + offsetS).filter((atS) => atS > -BEFORE_FILE_S);
  const beatsS = extend(inFileS, endS);
  return { beatsS, fixed: { ...fixed, beatS: beatsS[0]! }, ...(slips && { slips }) };
}

/** Where every group has its beats. The same place for all, unless the song leaves its grid. */
function placesOf(groups: readonly Float64Array[], home: number): readonly number[] {
  let places: readonly number[] = groups.map(() => home);
  for (let round = 1; ; round++) {
    const fits = fitsOf(groups, usualOf(groups, places, home), home);
    const path = bestPath(fits, PRICES);
    if (round < ROUNDS) {
      places = path.places;
      continue;
    }
    const still = fits.reduce((sum, fit) => sum.map((value, place) => value + fit[place]!));
    const stay = highest(still);
    const slips = path.worth - still[stay]! >= GAIN && staysAway(path.places, stay);
    return slips ? path.places : groups.map(() => stay);
  }
}

/** How much starts at each place from half a beat before some beats to half a beat after. */
function aroundBeats(strokes: Float32Array, beatsS: readonly number[], home: number): Float64Array {
  return Float64Array.from({ length: 2 * home }, (_, place) =>
    beatsS.reduce(
      (sum, atS) => sum + (strokes[Math.round(atS * PER_S) + (place - home) * STEP] ?? 0),
      0,
    ),
  );
}

/** What the song plays around a beat when every group is moved to its place. */
function usualOf(
  groups: readonly Float64Array[],
  places: readonly number[],
  home: number,
): Float64Array {
  const usual = new Float64Array(2 * home);
  groups.forEach((group, g) => {
    for (let i = 0; i < usual.length; i++)
      usual[i]! += group[(i + places[g]! + home) % usual.length]!;
  });
  const average = usual.reduce((a, b) => a + b, 0) / usual.length;
  return usual.map((value) => value - average);
}

/** How well every group fits what is usual, at every place. A quiet group says little, and scores little. */
function fitsOf(
  groups: readonly Float64Array[],
  usual: Float64Array,
  home: number,
): Float64Array[] {
  const fits = groups.map((group) => {
    // Twice, because a beat goes round: what comes before it belongs to the end of the last one.
    const twice = Float64Array.of(...group, ...group);
    return Float64Array.from(usual, (_, place) => {
      const from = (place + home) % usual.length;
      let sum = 0;
      for (let i = 0; i < usual.length; i++) sum += usual[i]! * twice[from + i]!;
      return sum;
    });
  });
  const perfect = quantile(
    fits.map((fit) => Math.max(...fit)),
    0.5,
  );
  return perfect > 0 ? fits.map((fit) => fit.map((value) => value / perfect)) : fits;
}

/** Whether a song is long enough and far enough away from one place to hear it. */
function staysAway(places: readonly number[], stay: number): boolean {
  const isAway = (place: number) => (Math.abs(place - stay) * STEP) / PER_S > HEARD_S;
  return places.some(
    (_, i) => i + HEARD_GROUPS <= places.length && places.slice(i, i + HEARD_GROUPS).every(isAway),
  );
}
