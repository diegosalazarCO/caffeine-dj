// The places a DJ would mark on a record, from how full the music is in every bar.
import { LINE_BARS } from '../grid.ts';
import { mean, quantile } from '../lib/stats.ts';
import type { Cues } from '../track.ts';
import { bandAt, BANDS, frameAt } from './hearing.ts';
import type { Senses } from './bars.ts';
import { averages, sumOf } from './rows.ts';

/** A mix takes up to 16 bars, and the basses change places in the middle of it. */
export const MIX_BARS = 16;
const HALF_MIX_BARS = 8;
/** A shorter song has no room for cues, and too few changes to tell where its groups of four begin. */
const FEWEST_BARS = 2 * MIX_BARS;
/** Music this full has all it takes to be mixed. 1 is the usual fullness of the song. */
const FULL = 0.75;
const THIN = 0.6;
const AUDIBLE = 0.1;
/** A drop that adds less is no event. */
const LEAST_JUMP = 0.15;
/** Lifts closer together are one: a fill, and then the chorus. */
const LIFT_APART_BARS = 8;
/** Come in or drop later than this, and too much of the song is missed. */
const LATEST_ENTRY = 1 / 3;
const LATEST_DROP = 0.6;
/** With fewer sounds on its beats than this, nobody can be sure of them. */
const CLEAR = 0.7;

/** How clear the beat is at its worst moment from one bar to another, from 0 to 1. */
export type Clearness = (fromBar: number, toBar: number) => number;

/** `barsS` are the bar lines. The first begins one of the song's own groups of four, see `firstLine`. */
export function findCues(barsS: readonly number[], senses: Senses, clearness: Clearness): Cues {
  const bars = barsS.length - 1;
  if (bars < FEWEST_BARS) return {};
  const { fullness, begins } = describeBars(barsS, senses);
  const average = (from: number, to: number) => mean(fullness.slice(Math.max(0, from), to));
  const lines: number[] = [];
  for (let bar = LINE_BARS * Math.ceil(begins / LINE_BARS); bar <= bars; bar += LINE_BARS)
    lines.push(bar);
  const isClear = (from: number, to: number) => clearness(Math.max(0, from), to) >= CLEAR;

  const jump = (bar: number) => average(bar, bar + 2 * LINE_BARS) - average(bar - LINE_BARS, bar);
  const lifts = lines.filter(
    (bar) =>
      bar >= begins + LINE_BARS &&
      average(bar, bar + 2 * LINE_BARS) >= FULL &&
      jump(bar) >= LEAST_JUMP &&
      isClear(bar - HALF_MIX_BARS, bar + HALF_MIX_BARS),
  );
  const highest = (of: readonly number[]) =>
    of.reduce<number | undefined>(
      (best, bar) => (best === undefined || jump(bar) > jump(best) ? bar : best),
      undefined,
    );
  const dropBar = highest(lifts.filter((bar) => bar <= LATEST_DROP * bars));
  const liftBars = lifts.filter(
    (bar) => highest(lifts.filter((other) => Math.abs(other - bar) < LIFT_APART_BARS)) === bar,
  );
  const mixInBar = lines.find(
    (bar) =>
      isClear(bar, bar + MIX_BARS) &&
      (bar === dropBar || (bar <= LATEST_ENTRY * bars && average(bar, bar + LINE_BARS) >= FULL)),
  );
  const thinsOut = fullness.findLastIndex((value) => value >= THIN) + 1;
  const latest = Math.min(thinsOut - HALF_MIX_BARS, bars - MIX_BARS);
  const mixOutBar = lines.findLast(
    (bar) => bar <= latest && bar >= bars / 2 && isClear(bar, bar + MIX_BARS),
  );
  const outroBar = lines.findLast((bar) => bar <= thinsOut && bar >= bars / 2);
  const clearUntilBar = lines.findLast((bar) => isClear(bar - LINE_BARS, bar));
  return {
    ...(mixInBar !== undefined && { mixInBar }),
    ...(dropBar !== undefined && { dropBar }),
    ...(liftBars.length && { liftBars }),
    ...(mixOutBar !== undefined && { mixOutBar }),
    ...(outroBar !== undefined && { outroBar }),
    ...(clearUntilBar !== undefined && clearUntilBar < lines.at(-1)! && { clearUntilBar }),
  };
}

interface BarSounds {
  readonly sound: Float64Array;
  /** How much goes on in each bar. */
  readonly fullness: readonly number[];
  /** The first bar with music. The pulse is carried back to the start of the file, which can be silent. */
  readonly begins: number;
}

function describeBars(barsS: readonly number[], senses: Senses): BarSounds {
  const bars = barsS.length - 1;
  const sound = averages(senses.heard.levels, BANDS, barsS.map(frameAt)).subarray(0, bars * BANDS);
  const fullness = fullnessOf(sound, barsS, senses);
  return { sound, fullness, begins: fullness.findIndex((value) => value >= AUDIBLE) };
}

/** How much goes on in each bar: all of the sound, the low end, and the kicks. */
function fullnessOf(sound: Float64Array, barsS: readonly number[], { onsets }: Senses): number[] {
  const bars = sound.length / BANDS;
  const low = bandAt(150);
  const perBar = (of: (bar: number) => number) => {
    const values = Array.from({ length: bars }, (_, bar) => of(bar));
    const usual = quantile(values, 0.8) || 1;
    return values.map((value) => Math.min(1.1, value / usual));
  };
  const all = perBar((bar) => mean(sound.subarray(bar * BANDS, (bar + 1) * BANDS)));
  const bass = perBar((bar) => mean(sound.subarray(bar * BANDS, bar * BANDS + low)));
  const kicks = perBar((bar) =>
    mean(onsets.kick.subarray(Math.max(0, frameAt(barsS[bar]!)), frameAt(barsS[bar + 1]!))),
  );
  return all.map((value, bar) => mean([value, bass[bar]!, kicks[bar]!]));
}

/**
 * The first bar, from 0 to 3, that begins one of the song's own groups of four: that of its first music, unless another
 * clearly fits better.
 */
export function firstLine(barsS: readonly number[], senses: Senses): number {
  const bars = barsS.length - 1;
  if (bars < FEWEST_BARS) return 0;
  const { sound, begins } = describeBars(barsS, senses);
  const changes = Array.from({ length: LINE_BARS }, () => [] as number[]);
  for (let bar = begins + 2; bar <= bars - 2; bar++) {
    const before = sumOf(sound, BANDS, bar - 2, bar);
    const after = sumOf(sound, BANDS, bar, bar + 2);
    const difference = mean(after.map((level, band) => Math.abs(level - before[band]!)));
    changes[(bar - begins) % LINE_BARS]!.push(difference ** 2);
  }
  const usual = changes.map(mean);
  const most = Math.max(...usual);
  return (begins + (most > 2 * usual[0]! ? usual.indexOf(most) : 0)) % LINE_BARS;
}
