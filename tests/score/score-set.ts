// Says how well the DJ decides, over simulated hours on a real library: which mixes it chooses, and where in the songs.
//
//   npm run score-set -- ~/DJ-Crates/bpm-cache.jsonl [--hours 8] [--seeds 3] [--json out.json]
//
// Shares are per cent, and `worst` is reached by one mix in twenty. It reads numbers and no sound: for what is heard, see
// score-mixes.ts. Nothing about the library may be committed.
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { STUDIO_OPTIONS } from '../../src/app/studio.ts';
import { genreOf } from '../../src/core/genre.ts';
import { landingBar, LINE_BARS } from '../../src/core/grid.ts';
import { keysClash } from '../../src/core/key.ts';
import { mean, quantile, roundTo } from '../../src/core/lib/stats.ts';
import { trimDb } from '../../src/core/loudness.ts';
import type { PlanStyle } from '../../src/core/plan.ts';
import { hasClearBeat, type TrackAnalysis } from '../../src/core/track.ts';
import { playSet, readLibrary, type PlayedMix, type PlayedSet } from './simulate.ts';

/** Kinds of mixes, and at which bar of the next song each of them opens up for it. */
const KINDS: Record<string, { styles: PlanStyle[]; opensAt: 'middleBar' | 'arrivalBar' }> = {
  long: { styles: ['blend', 'relay'], opensAt: 'middleBar' },
  builds: { styles: ['echo', 'sweep', 'glitch'], opensAt: 'arrivalBar' },
  bridges: { styles: ['bridge'], opensAt: 'arrivalBar' },
};

/**
 * Whether a bar begins a group of four, as the song itself is built. Its cues lie on those groups, which an older analyser
 * did not count from bar 0. Null where nobody knows.
 */
function isOnLine({ cues = {} }: TrackAnalysis, bar: number): boolean | null {
  const cue = cues.liftBars?.[0] ?? cues.dropBar ?? cues.mixInBar ?? cues.mixOutBar;
  return cue === undefined ? null : (Math.round(bar) - cue) % LINE_BARS === 0;
}
const share = (values: readonly (boolean | null)[]) => {
  const known = values.filter((value) => value !== null);
  return roundTo((100 * known.filter(Boolean).length) / known.length, 1);
};

export function scoreSets(sets: readonly PlayedSet[]) {
  const mixes = sets.flatMap((set) => set.mixes);
  const together = mixes.filter(({ mix }) => mix.plan.beatMatched);
  const styles = Object.entries(Object.groupBy(mixes, ({ mix }) => mix.plan.style));
  const hours = sets.reduce((sum, set) => sum + set.hours, 0);
  const both = (of: (song: TrackAnalysis) => number | undefined) => (mix: PlayedMix) =>
    Math.abs((of(mix.from.analysis) ?? NaN) - (of(mix.to.analysis) ?? NaN));
  const spread = (values: readonly number[]) => ({
    mean: roundTo(mean(values), 3),
    worst: roundTo(quantile(values, 0.95), 3),
  });
  const changesGenre = ({ from, to }: PlayedMix) => genreOf(from.analysis) !== genreOf(to.analysis);
  /** Of the mixes into a song with a moment to lead to, by kind. */
  const byKind = (test: (landing: number, mix: PlayedMix, opensAt: number) => boolean) =>
    Object.fromEntries(
      Object.entries(KINDS).map(([kind, { styles, opensAt }]) => {
        const some = mixes.filter(({ mix }) => styles.includes(mix.plan.style));
        const passed = some.map((mix) => {
          const landing = landingBar(mix.to.analysis);
          return landing === undefined ? null : test(landing, mix, mix[opensAt]);
        });
        return [kind, share(passed)];
      }),
    );
  return {
    mixesPerHour: roundTo(mixes.length / hours, 1),
    touchesPerHour: roundTo(sets.reduce((sum, set) => sum + set.touches, 0) / hours, 1),
    styles: Object.fromEntries(
      styles
        .map(([style, of]) => [style, roundTo((100 * of!.length) / mixes.length, 1)] as const)
        .sort(([, a], [, b]) => b - a),
    ),
    leavesOnOwnFourBarLine: share(
      mixes
        .filter(({ from }) => hasClearBeat(from.analysis))
        .map(({ from, leaveBar }) => isOnLine(from.analysis, leaveBar)),
    ),
    entersOnOwnFourBarLine: share(together.map((mix) => isOnLine(mix.to.analysis, mix.entryBar))),
    opensOnTheDrop: byKind((landing, _, opensAt) => Math.abs(landing - opensAt) < 0.1),
    dropsBuried: byKind(
      (landing, { entryBar }, opensAt) => landing > entryBar - 0.1 && landing < opensAt - 0.1,
    ),
    clashingKeysTogether: share(
      together.map(({ from, to }) => keysClash(from.analysis.key, to.analysis.key)),
    ),
    stretch: spread(together.map(({ mix }) => Math.abs(mix.incoming.segments[0]!.rate - 1))),
    energyJump: spread(mixes.map(both((song) => song.sound?.energy))),
    loudnessJumpLu: spread(mixes.map(both((song) => song.integratedLufs + trimDb(song)))),
    changesOfGenre: share(mixes.map(changesGenre)),
    changesLedByBand: share(
      mixes.filter(changesGenre).map(({ mix }) => mix.plan.style === 'bridge'),
    ),
    // Songs in a row, for each night on its own.
    genreRun: roundTo(
      mean(sets.map((set) => (set.mixes.length + 1) / (set.mixes.filter(changesGenre).length + 1))),
      2,
    ),
    unsureSongs: share(mixes.map(({ to }) => !hasClearBeat(to.analysis))),
    unheardS: spread(mixes.map(({ unheardS }) => unheardS)),
    nextSongAloneAtS: spread(mixes.map(({ arrivalS }) => arrivalS)),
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
  for (const [name, value] of Object.entries(score)) {
    const parts = Object.entries(value).map(([part, number]) => `${part} ${number}`);
    console.log(name.padEnd(24), typeof value === 'number' ? value : parts.join(', '));
  }
  if (values.json) writeFileSync(values.json, JSON.stringify(score, null, 2));
}
