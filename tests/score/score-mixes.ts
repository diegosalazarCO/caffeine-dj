// Says how the DJ's mixes are heard: renders real pairs of a library through the real sound engine and measures them.
//
//   npm run score-mixes -- ~/DJ-Crates/bpm-cache.jsonl /tmp/mixes [--count 60] [--jobs 6] [--pairs pairs.json]
//
// The folder gets the sound and `pairs.json`. Give that file to a later run to hear the same pairs mixed by other code.
// Songs and renders stay outside the repository.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { audioInput, ffmpeg, filterLog } from '../../shared/ffmpeg.ts';
import { loudnessFilter } from '../../shared/loudness.ts';
import { decodeWav, encodeWav } from '../../shared/wav.ts';
import { STUDIO_OPTIONS } from '../../src/app/studio.ts';
import { PHRASE_BARS, sourceAtBeat } from '../../src/core/grid.ts';
import { mean, quantile, roundTo } from '../../src/core/lib/stats.ts';
import type { Mix, PlanStyle } from '../../src/core/plan.ts';
import type { Cues, TrackAnalysis } from '../../src/core/track.ts';
import { openHarness, type OpenHarness } from '../e2e/audio/open-harness.ts';
import type { SetOptions } from '../e2e/audio/set.ts';
import { flamOf } from './flam.ts';
import { playSet, readLibrary, type Song } from './simulate.ts';

/** Bars of the first song before its mix. */
const LEAD_BARS = 24;
const RATE = 48_000;

interface Pair {
  readonly from: string;
  readonly to: string;
  readonly startBar: number;
  readonly seed: number;
  readonly played: readonly PlanStyle[];
}

export interface MixScore {
  readonly pair: string;
  readonly style: string;
  readonly lengthS: number;
  /** The quietest 3 seconds, against the quieter of the two songs. */
  readonly dipLu: number;
  /** The loudest 3 seconds, against the louder one. */
  readonly bumpLu: number;
  /** How much louder the second song is than the first. */
  readonly stepLu: number;
  /** How late the second drummer is, and how sure that is. Only where both play together. */
  readonly flam?: { readonly ms: number; readonly peak: number };
}

/** The song from a bar on, as a file of its own would be analysed. */
function cutAt(analysis: TrackAnalysis, bar: number, cutS: number): TrackAnalysis {
  const { grid, cues = {}, musicEndS } = analysis;
  const beat = bar * grid.beatsPerBar;
  const later = (at: number) => at - bar;
  const { liftBars, ...single } = cues;
  const kept = Object.entries(single).filter(([, at]) => at >= bar);
  const moved: Cues = {
    ...Object.fromEntries(kept.map(([name, at]) => [name, later(at)])),
    ...(liftBars && { liftBars: liftBars.filter((at) => at >= bar).map(later) }),
  };
  return {
    ...{ ...analysis, musicEndS: musicEndS - cutS, cues: moved },
    grid: {
      ...{ ...grid, firstDownbeatS: sourceAtBeat(grid, beat) - cutS },
      ...(grid.beatsS && { beatsS: grid.beatsS.slice(beat).map((atS) => atS - cutS) }),
    },
  };
}

const shortTerm = (file: string) =>
  [
    ...filterLog(file, loudnessFilter('sample', 'info')).matchAll(
      /t:\s*([\d.]+)\s.*?S:\s*(-?[\d.]+)/g,
    ),
  ].map((found) => ({ atS: Number(found[1]), lufs: Number(found[2]) }));

function scoreMix(pair: string, file: string, mix: Mix, wav: Float32Array[]): MixScore {
  const { startS, endS, plan } = mix;
  const levels = shortTerm(file);
  const between = (fromS: number, toS: number) =>
    levels.filter(({ atS }) => atS >= fromS && atS <= toS).map(({ lufs }) => lufs);
  const before = quantile(between(startS - 16, startS), 0.5);
  const after = quantile(between(endS + 3, endS + 19), 0.5);
  const during = between(startS + 1, endS + 2);
  const flam = plan.beatMatched && flamOf([wav[2]!, wav[3]!], RATE, mix);
  return {
    ...{ pair, style: plan.style, lengthS: roundTo(endS - startS, 1) },
    dipLu: roundTo(Math.min(0, Math.min(...during) - Math.min(before, after)), 1),
    bumpLu: roundTo(Math.max(0, Math.max(...during) - Math.max(before, after)), 1),
    stepLu: roundTo(after - before, 1),
    ...(flam && { flam }),
  };
}

export function summary(scores: readonly MixScore[]) {
  const spread = (values: readonly number[]) => ({
    median: roundTo(quantile(values, 0.5), 1),
    worst: roundTo(quantile(values, 0.9), 1),
  });
  const of = (some: readonly MixScore[]) => {
    const flams = some.flatMap(({ flam }) => (flam && flam.peak > 0.15 ? [Math.abs(flam.ms)] : []));
    return {
      mixes: some.length,
      dipLu: spread(some.map(({ dipLu }) => -dipLu)),
      bumpLu: spread(some.map(({ bumpLu }) => bumpLu)),
      stepLu: spread(some.map(({ stepLu }) => Math.abs(stepLu))),
      ...(flams.length && {
        flamMs: { heardIn: flams.length, ...spread(flams) },
        tight: roundTo(mean(flams.map((ms) => (ms <= 20 ? 100 : 0))), 0),
      }),
    };
  };
  const styles = Object.entries(Object.groupBy(scores, ({ style }) => style));
  return {
    all: of(scores),
    ...Object.fromEntries(styles.map(([style, some]) => [style, of(some!)])),
  };
}

/** An equal number of each style, from as many nights as it takes. */
async function choosePairs(songs: readonly Song[], count: number): Promise<Pair[]> {
  const mixes = (
    await Promise.all(
      [101, 102, 103].map((seed) => playSet(songs, { hours: 8, seed, options: STUDIO_OPTIONS })),
    )
  ).flatMap((set) => set.mixes);
  const styles = Object.values(Object.groupBy(mixes, ({ mix }) => mix.plan.style));
  const pairs: Pair[] = [];
  for (let i = 0; pairs.length < count && styles.some((of) => of!.length > i); i++)
    for (const of of styles) {
      const mix = of![i];
      if (!mix || pairs.length >= count) continue;
      const { from, to, startBar, seed, played } = mix;
      pairs.push({ from: from.id, to: to.id, startBar: Math.round(startBar), seed, played });
    }
  return pairs;
}

interface Render extends Omit<Pair, 'from' | 'to'> {
  readonly first: Song;
  readonly second: Song;
  readonly folder: string;
  readonly out: string;
  readonly name: string;
}

/** Plays the end of one song and the beginning of the other, as the app would. */
async function renderPair(
  { page, save }: OpenHarness,
  { first, second, startBar, seed, played, folder, out, name }: Render,
): Promise<MixScore> {
  // A whole number of phrases, so that the bars keep their places in them.
  const bar = PHRASE_BARS * Math.max(0, Math.floor((startBar - LEAD_BARS) / PHRASE_BARS));
  const { grid } = first.analysis;
  const cutS = Math.max(0, sourceAtBeat(grid, bar * grid.beatsPerBar) - 0.2);
  const live = cutAt(first.analysis, bar, cutS);
  const copy = (file: string, name: string, from = 0) =>
    ffmpeg([
      ...audioInput(file, { from }),
      ...['-map', '0:a:0', '-t', '240', '-ar', String(RATE), '-y', join(folder, name)],
    ]);
  copy(first.file, 'from.flac', cutS);
  copy(second.file, 'to.flac');
  const request: SetOptions = {
    tracks: [
      { id: 'from', title: 'from', analysis: live, url: 'from.flac' },
      { id: 'to', title: 'to', analysis: second.analysis, url: 'to.flac' },
    ],
    durationS: Math.min(220, live.musicEndS + 45),
    ...{ ...STUDIO_OPTIONS, maxSoloBars: Infinity, preset: 'auto', seed, played },
    bareDecks: true,
  };
  const raw = join(folder, 'raw.wav');
  const { commands, problems } = await save(raw, () =>
    page.evaluate((o) => globalThis.harness.set('mix.wav', o), request),
  );
  const command = commands.find(({ type }) => type === 'mix');
  if (command?.type !== 'mix') throw new Error(`no mix ${JSON.stringify(problems)}`);
  const wav = decodeWav(readFileSync(raw));
  const file = join(out, `${name}-${command.mix.plan.style}.wav`);
  writeFileSync(file, encodeWav(wav.slice(0, 2), RATE));
  return scoreMix(name, file, command.mix, wav);
}

async function main(
  cache: string,
  out: string,
  options: { count: number; jobs: number; pairs?: string },
) {
  const library = readLibrary(cache);
  const songs = new Map(library.map((song) => [song.id, song]));
  mkdirSync(out, { recursive: true });
  const pairs: Pair[] = options.pairs
    ? JSON.parse(readFileSync(options.pairs, 'utf8'))
    : await choosePairs(library, options.count);
  writeFileSync(join(out, 'pairs.json'), JSON.stringify(pairs));

  const scores: MixScore[] = [];
  let next = 0;
  const work = async (_: unknown, job: number) => {
    const folder = resolve(out, `job-${job}`);
    mkdirSync(folder, { recursive: true });
    const harness = await openHarness(folder, 4300 + job);
    try {
      while (next < pairs.length) {
        const index = next++;
        const { from, to, ...rest } = pairs[index]!;
        const [first, second] = [songs.get(from), songs.get(to)];
        if (!first || !second || !existsSync(first.file) || !existsSync(second.file)) continue;
        const name = String(index).padStart(3, '0');
        // One pair that fails says nothing about the others.
        const score = await renderPair(harness, {
          folder,
          out,
          name,
          first,
          second,
          ...rest,
        }).catch((error: Error) => console.error(`${name}: ${error.message}`));
        if (!score) continue;
        scores[index] = score;
        console.error(JSON.stringify(score));
      }
    } finally {
      await harness.close();
      rmSync(folder, { recursive: true, force: true });
    }
  };
  await Promise.all(Array.from({ length: options.jobs }, work));
  const done = scores.filter(Boolean);
  writeFileSync(join(out, 'scores.json'), JSON.stringify(done, null, 1));
  console.log(JSON.stringify(summary(done), null, 1));
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      count: { type: 'string', default: '60' },
      jobs: { type: 'string', default: '6' },
      pairs: { type: 'string' },
    },
  });
  const [cache, out] = positionals;
  if (!cache || !out)
    throw new Error('Use: npm run score-mixes -- bpm-cache.jsonl folder [--count 60] [--jobs 6]');
  const { count, jobs, pairs } = values;
  await main(cache, out, { count: Number(count), jobs: Number(jobs), ...(pairs && { pairs }) });
}
