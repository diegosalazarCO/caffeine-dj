// How loud a song is bar by bar, so that a mix can be heard before it is played.
import { sourceAtBeat, wholeBars } from '../grid.ts';
import { dbToGain, dbToPower, powerToDb } from '../lib/decibels.ts';
import { PowerSpectrum } from '../lib/fft.ts';
import { mean } from '../lib/stats.ts';
import { LOW_MID_HZ, MID_HIGH_HZ } from '../plan.ts';
import type { BarLevels, TrackAnalysis } from '../track.ts';
import { ANALYSIS_RATE } from './hearing.ts';

const WINDOW = 2048;
const HOP = 1024;
/** Silence is not minus infinity, which JSON would turn into null. */
const SILENT_DB = -60;
/** Bars that lie further below the mean do not count for the loudness of a song: the gate of EBU R128. */
const GATE_DB = -10;

/** What an ear makes of a frequency, as a power: the two filters of ITU-R BS.1770, as they were before they were digital. */
function kWeight(hz: number): number {
  const power = (w: number, q: number, [atRest, turning, above]: readonly number[]) =>
    ((atRest! - above! * w * w) ** 2 + (turning! * w) ** 2) / ((1 - w * w) ** 2 + (w / q) ** 2);
  const [headQ, headGain] = [0.7072, dbToGain(4)];
  const head = power(hz / 1682, headQ, [1, Math.sqrt(headGain) / headQ, headGain]);
  return head * power(hz / 38.14, 0.5003, [0, 0, 1]);
}

/** The share of a frequency that passes a crossover upwards. The rest of it goes down, so nothing is lost. */
const above = (hz: number, crossoverHz: number) => 1 / (1 + (crossoverHz / hz) ** 4);

/** How much every bin adds to each band. */
const WEIGHTS = (() => {
  const bins = Array.from({ length: WINDOW / 2 }, (_, bin) => (bin * ANALYSIS_RATE) / WINDOW);
  const of = (share: (hz: number) => number) =>
    Float64Array.from(bins, (hz) => (hz ? kWeight(hz) * share(hz) : 0));
  return {
    low: of((hz) => 1 - above(hz, LOW_MID_HZ)),
    mid: of((hz) => above(hz, LOW_MID_HZ) * (1 - above(hz, MID_HIGH_HZ))),
    high: of((hz) => above(hz, LOW_MID_HZ) * above(hz, MID_HIGH_HZ)),
  };
})();

export function barLevels(
  mono: Float32Array,
  track: Pick<TrackAnalysis, 'grid' | 'musicEndS'>,
): BarLevels {
  const { grid } = track;
  const lineAt = (bar: number) => sourceAtBeat(grid, bar * grid.beatsPerBar) * ANALYSIS_RATE;
  const spectrum = new PowerSpectrum(WINDOW);
  const bins = new Float64Array(spectrum.bins);
  const bars = Array.from({ length: wholeBars(track) }, (_, bar) => {
    const sums = { low: 0, mid: 0, high: 0 };
    let frames = 0;
    for (let at = Math.round(lineAt(bar)); at < lineAt(bar + 1); at += HOP, frames++) {
      spectrum.read(mono, at - WINDOW / 2, bins);
      for (let bin = 1; bin < bins.length; bin++) {
        sums.low += bins[bin]! * WEIGHTS.low[bin]!;
        sums.mid += bins[bin]! * WEIGHTS.mid[bin]!;
        sums.high += bins[bin]! * WEIGHTS.high[bin]!;
      }
    }
    return { low: sums.low / frames, mid: sums.mid / frames, high: sums.high / frames };
  });

  const loudness = bars.map(({ low, mid, high }) => low + mid + high);
  const gate = mean(loudness) * dbToPower(GATE_DB);
  const song = mean(loudness.filter((power) => power >= gate));
  const inDb = (power: number) => Math.max(SILENT_DB, Math.round(powerToDb(power / song)));
  return {
    low: bars.map(({ low }) => inDb(low)),
    mid: bars.map(({ mid }) => inDb(mid)),
    high: bars.map(({ high }) => inDb(high)),
  };
}
