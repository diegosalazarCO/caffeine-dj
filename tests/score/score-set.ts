// Says how well the DJ decides, over simulated hours on a real library: which mixes it chooses, and where in the songs.
//
//   npm run score-set -- ~/DJ-Crates/bpm-cache.jsonl [--hours 8] [--seeds 3] [--json out.json]
//
// It reads numbers and no sound. For what is heard, see score-mixes.ts. Nothing about the library may be committed.
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { STUDIO_OPTIONS } from '../../src/app/studio.ts';
import { genreOf } from '../../src/core/genre.ts';
import { keysClash } from '../../src/core/key.ts';
import { mean, quantile, roundTo } from '../../src/core/lib/stats.ts';
import type { TrackAnalysis } from '../../src/core/track.ts';
import { playSet, readLibrary, type PlayedMix, type PlayedSet } from './simulate.ts';

/** The cues lie on the song's own groups of four bars, which need not begin at bar 0. */
const cueBars = ({ cues = {} }: TrackAnalysis) => [
  ...(cues.liftBars ?? []),
  ...[cues.dropBar, cues.mixInBar, cues.mixOutBar].filter((bar) => bar !== undefined),
];
const lineOf = (song: TrackAnalysis, every: number) => {
  const [cue] = cueBars(song);
  return cue === undefined ? null : cue % every;
};
/** Whether a bar begins a group of so many, as the song itself is built. Null where nobody knows. */
const isOnLine = (song: TrackAnalysis, bar: number, every: number): boolean | null => {
  const line = lineOf(song, every);
  return line === null ? null : Math.round(bar) % every === line;
};
const share = (values: readonly (boolean | null)[]) => {
  const known = values.filter((value) => value !== null);
  return roundTo((100 * known.filter(Boolean).length) / known.length, 1);
};

export function scoreSets(sets: readonly PlayedSet[]) {
  const mixes = sets.flatMap((set) => set.mixes);
  const together = mixes.filter(({ mix }) => mix.plan.beatMatched);
  const builds = mixes.filter(({ mix }) => ['echo', 'sweep', 'glitch'].includes(mix.plan.style));
  const styles = Object.entries(Object.groupBy(mixes, ({ mix }) => mix.plan.style));
  const hours = sets.reduce((sum, set) => sum + set.hours, 0);
  const both = (of: (song: TrackAnalysis) => number | undefined) => (mix: PlayedMix) =>
    Math.abs((of(mix.from.analysis) ?? NaN) - (of(mix.to.analysis) ?? NaN));
  const spread = (values: readonly number[]) => ({
    mean: roundTo(mean(values), 3),
    worst: roundTo(quantile(values, 0.95), 3),
  });
  const beats = ({ from }: PlayedMix) => from.analysis.grid.confidence >= 0.5;
  return {
    mixesPerHour: roundTo(mixes.length / hours, 1),
    touchesPerHour: roundTo(sets.reduce((sum, set) => sum + set.touches, 0) / hours, 1),
    styles: Object.fromEntries(
      styles
        .map(([style, of]) => [style, roundTo((100 * of!.length) / mixes.length, 1)] as const)
        .sort(([, a], [, b]) => b - a),
    ),
    leavesOnOwnFourBarLine: share(
      mixes.filter(beats).map((mix) => isOnLine(mix.from.analysis, mix.startBar, 4)),
    ),
    entersOnOwnFourBarLine: share(
      together.map((mix) => isOnLine(mix.to.analysis, mix.entryBar, 4)),
    ),
    buildsLandOnTheDrop: share(
      builds.map(({ to, arrivalBar }) => {
        const drop = to.analysis.cues?.dropBar;
        return drop === undefined ? null : Math.abs(arrivalBar - drop) < 0.1;
      }),
    ),
    clashingKeysTogether: share(
      together.map(({ from, to }) => keysClash(from.analysis.key, to.analysis.key)),
    ),
    stretch: spread(together.map(({ mix }) => Math.abs(mix.incoming.segments[0]!.rate - 1))),
    energyJump: spread(mixes.map(both((song) => song.sound?.energy))),
    loudnessJumpLu: spread(mixes.map(both((song) => song.integratedLufs))),
    changesOfGenre: share(
      mixes.map(({ from, to }) => genreOf(from.analysis) !== genreOf(to.analysis)),
    ),
    unheardS: spread(mixes.map(({ unheardS }) => unheardS)),
    aloneMinutes: roundTo(mean(mixes.map(({ aloneS }) => aloneS)) / 60, 2),
    problems: sets.reduce((sum, set) => sum + set.problems, 0),
  };
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      hours: { type: 'string', default: '8' },
      seeds: { type: 'string', default: '3' },
      json: { type: 'string' },
    },
  });
  const [cache] = positionals;
  if (!cache) throw new Error('Use: npm run score-set -- bpm-cache.jsonl [--hours 8] [--seeds 3]');
  const songs = readLibrary(cache);
  const sets: PlayedSet[] = [];
  for (let seed = 1; seed <= Number(values.seeds); seed++)
    sets.push(await playSet(songs, { hours: Number(values.hours), seed, options: STUDIO_OPTIONS }));
  const score = scoreSets(sets);
  console.log(JSON.stringify(score, null, 2));
  if (values.json) writeFileSync(values.json, JSON.stringify(score, null, 2));
}
