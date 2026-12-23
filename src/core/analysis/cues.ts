// The places a DJ would mark on a record, from how full the music is in every bar.
import { mean, quantile } from '../lib/stats.ts';
import type { Cues } from '../track.ts';
import { bandAt, BANDS, frameAt } from './hearing.ts';
import type { Senses } from './bars.ts';
import { averages, sumOf } from './rows.ts';

/** Music is made in groups of four bars. */
const LINE_BARS = 4;
/** A mix takes up to 16 bars, and the basses change places in the middle of it. */
const MIX_BARS = 16;
const HALF_MIX_BARS = 8;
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

/** `barsS` are the bar lines. */
export function findCues(barsS: readonly number[], senses: Senses): Cues {
  const bars = barsS.length - 1;
  if (bars < 2 * MIX_BARS) return {};
  const sound = averages(senses.heard.levels, BANDS, barsS.map(frameAt)).subarray(0, bars * BANDS);
  const fullness = fullnessOf(sound, barsS, senses);
  const average = (from: number, to: number) => mean(fullness.slice(Math.max(0, from), to));
  // The pulse is carried back to the start of the file, which can be silent.
  const begins = fullness.findIndex((value) => value >= AUDIBLE);
  const lines: number[] = [];
  for (let bar = firstLine(sound, begins); bar < bars; bar += LINE_BARS) lines.push(bar);

  const jump = (bar: number) => average(bar, bar + 2 * LINE_BARS) - average(bar - LINE_BARS, bar);
  const lifts = lines.filter(
    (bar) =>
      bar >= begins + LINE_BARS &&
      average(bar, bar + 2 * LINE_BARS) >= FULL &&
      jump(bar) >= LEAST_JUMP,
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
      bar === dropBar || (bar <= LATEST_ENTRY * bars && average(bar, bar + LINE_BARS) >= FULL),
  );
  const thinsOut = fullness.findLastIndex((value) => value >= THIN) + 1;
  const latest = Math.min(thinsOut - HALF_MIX_BARS, bars - MIX_BARS);
  const mixOutBar = lines.findLast((bar) => bar <= latest && bar >= bars / 2);
  return {
    ...(mixInBar !== undefined && { mixInBar }),
    ...(dropBar !== undefined && { dropBar }),
    ...(liftBars.length && { liftBars }),
    ...(mixOutBar !== undefined && { mixOutBar }),
  };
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

/** The bar in which the song's groups of four begin: its first one, unless another clearly fits better. */
function firstLine(sound: Float64Array, begins: number): number {
  const bars = sound.length / BANDS;
  const changes = Array.from({ length: LINE_BARS }, () => [] as number[]);
  for (let bar = begins + 2; bar <= bars - 2; bar++) {
    const before = sumOf(sound, BANDS, bar - 2, bar);
    const after = sumOf(sound, BANDS, bar, bar + 2);
    const difference = mean(after.map((level, band) => Math.abs(level - before[band]!)));
    changes[(bar - begins) % LINE_BARS]!.push(difference ** 2);
  }
  const usual = changes.map(mean);
  const most = Math.max(...usual);
  return begins + (most > 2 * usual[0]! ? usual.indexOf(most) : 0);
}
