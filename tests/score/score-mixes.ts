// Says how the DJ's mixes are heard: renders real pairs of a library through the real sound engine and measures them.
//
//   npm run score-mixes -- ~/DJ-Crates/bpm-cache.jsonl /tmp/mixes [--count 60] [--jobs 6] [--pairs pairs.json]
//
// The folder gets the sound of each mix, its plan under the same name, and `pairs.json`. Give that list to a later run to hear
// the same pairs mixed by other code. The songs are looked for beside the cache, or in the folder that `--songs` names. Songs
// and renders stay outside the repository.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { audioInput, ffmpeg, filterLog, type Excerpt } from '../../shared/ffmpeg.ts';
import { loudnessFilter } from '../../shared/loudness.ts';
import { decodeWav, encodeWav } from '../../shared/wav.ts';
import { STUDIO_OPTIONS } from '../../src/app/studio.ts';
import type { SoundCommand } from '../../src/core/conductor/state.ts';
import type { Deck } from '../../src/core/deck.ts';
import { dipOf } from '../../src/core/foresight.ts';
import { PHRASE_BARS, sourceAtBeat } from '../../src/core/grid.ts';
import { KIT_FILES } from '../../src/core/kit-files.ts';
import { quantile, roundTo } from '../../src/core/lib/stats.ts';
import type { DeckStart, Mix, PlanStyle, Routine } from '../../src/core/plan.ts';
import type { Cues, TrackAnalysis } from '../../src/core/track.ts';
import { genresIn } from '../e2e/audio/measure.ts';
import { openHarness, type OpenHarness } from '../e2e/audio/open-harness.ts';
import type { SetOptions } from '../e2e/audio/set.ts';
import { flamOf, type Flam } from './flam.ts';
import { playSet, readLibrary, type Song } from './simulate.ts';

/** Bars of the first song before its mix. */
const LEAD_BARS = 24;
const RATE = 48_000;
/** Attacks that agree less than this are not of drums, or not in both songs. */
const AUDIBLE_PEAK = 0.15;
/** Two strokes further apart than this are heard as two. */
const TIGHT_MS = 20;

interface Pair {
  readonly from: string;
  readonly to: string;
  readonly startBar: number;
  readonly seed: number;
  readonly played: readonly PlanStyle[];
  /** Missing in lists of pairs from before the band had any. */
  readonly routines?: readonly Routine[];
}

export interface MixScore {
  readonly pair: string;
  readonly style: string;
  readonly lengthS: number;
  /** The quietest 3 seconds, against the quieter of the two songs. */
  readonly dipLu: number;
  /** What the DJ expected the dip to be when it chose the style. */
  readonly expectedLu?: number;
  /**
   * How far the mix falls under the louder of the two songs, had each played alone at that moment. Unlike the dip it does
   * not blame the mix for a quiet place in a song. Only where both play together.
   */
  readonly holeLu?: number;
  /** The loudest 3 seconds, against the louder one. */
  readonly bumpLu: number;
  /** How much louder the second song is than the first. */
  readonly stepLu: number;
  /** Whether the two drummers play together. Only where both are heard. */
  readonly flam?: Flam;
}

/** The song from a bar on, as a file of its own would be analysed. */
function cutAt(analysis: TrackAnalysis, bar: number, cutS: number): TrackAnalysis {
  const { grid, cues = {}, musicEndS, levels } = analysis;
  const beat = bar * grid.beatsPerBar;
  const later = (at: number) => at - bar;
  const { liftBars, clearUntilBar, ...single } = cues;
  const kept = Object.entries(single).filter(([, at]) => at >= bar);
  const moved: Cues = {
    ...Object.fromEntries(kept.map(([name, at]) => [name, later(at)])),
    ...(liftBars && { liftBars: liftBars.filter((at) => at >= bar).map(later) }),
    // A beat that was lost before the cut is not found again after it.
    ...(clearUntilBar !== undefined && { clearUntilBar: Math.max(0, later(clearUntilBar)) }),
  };
  return {
    ...{ ...analysis, musicEndS: musicEndS - cutS, cues: moved },
    ...(levels && {
      levels: {
        low: levels.low.slice(bar),
        mid: levels.mid.slice(bar),
        high: levels.high.slice(bar),
      },
    }),
    grid: {
      ...{ ...grid, firstDownbeatS: sourceAtBeat(grid, beat) - cutS },
      ...(grid.beatsS && { beatsS: grid.beatsS.slice(beat).map((atS) => atS - cutS) }),
    },
  };
}

type Span = readonly [fromS: number, toS: number];
type Levels = (span: Span) => number[];

/** The loudness of the last 3 seconds, ten times a second, of a file or of one channel in it. */
function levelsOf(file: string, channel?: number): Levels {
  const only = channel === undefined ? '' : `pan=mono|c0=c${channel},`;
  const log = filterLog(file, only + loudnessFilter('sample', 'info'));
  const levels = [...log.matchAll(/t:\s*([\d.]+)\s.*?S:\s*(-?[\d.]+)/g)].map((found) => ({
    atS: Number(found[1]),
    lufs: Number(found[2]),
  }));
  return ([fromS, toS]) =>
    levels.filter(({ atS }) => atS >= fromS && atS <= toS).map(({ lufs }) => lufs);
}

const median = (levels: readonly number[]) => quantile(levels, 0.5);

/** How far the mix lies under the louder deck where it does so most. `alone` says where each deck is heard alone. */
function holeOf(heard: Levels, decks: readonly Levels[], alone: readonly Span[], during: Span) {
  const songs = decks.map((deck, i) => {
    // The decks are measured before their strips, and each strip has a gain of its own.
    const gain = median(heard(alone[i]!)) - median(deck(alone[i]!));
    return deck(during).map((lufs) => lufs + gain);
  });
  const under = heard(during).map((lufs, at) => lufs - Math.max(...songs.map((song) => song[at]!)));
  return Math.min(0, ...under);
}

/** `raw` has what each deck plays before its strip as channels 3 and 4. */
function scoreMix(
  pair: string,
  file: string,
  mix: Mix,
  raw: string,
  wav: readonly Float32Array[],
): MixScore {
  const { startS, endS, plan } = mix;
  const heard = levelsOf(file);
  const alone: readonly Span[] = [
    [startS - 16, startS],
    [endS + 3, endS + 19],
  ];
  const during: Span = [startS + 1, endS + 2];
  const levels = heard(during);
  const [before, after] = alone.map((span) => median(heard(span))) as [number, number];
  const flam = plan.beatMatched && flamOf([wav[2]!, wav[3]!], mix);
  return {
    ...{ pair, style: plan.style, lengthS: roundTo(endS - startS, 1) },
    dipLu: roundTo(Math.min(0, Math.min(...levels) - Math.min(before, after)), 1),
    ...(plan.beatMatched && {
      holeLu: roundTo(holeOf(heard, [levelsOf(raw, 2), levelsOf(raw, 3)], alone, during), 1),
    }),
    bumpLu: roundTo(Math.max(0, Math.max(...levels) - Math.max(before, after)), 1),
    stepLu: roundTo(after - before, 1),
    ...(flam && { flam }),
  };
}

/** 0 is perfect in each of them. */
const FAULTS: Readonly<Record<string, (score: MixScore) => number | undefined>> = {
  'dip LU': ({ dipLu }) => -dipLu,
  'dip not expected LU': ({ dipLu, expectedLu }) =>
    expectedLu === undefined ? undefined : Math.abs(dipLu - expectedLu),
  'hole LU': ({ holeLu }) => holeLu && -holeLu,
  'bump LU': ({ bumpLu }) => bumpLu,
  'step LU': ({ stepLu }) => Math.abs(stepLu),
  'flam ms': ({ flam }) => flam?.ms && Math.abs(flam.ms),
};

/** The worst is what one mix in ten reaches. */
function summary(scores: readonly MixScore[]): Record<string, number> {
  const numbers: Record<string, number> = { mixes: scores.length };
  for (const [name, faultOf] of Object.entries(FAULTS)) {
    const values = scores.flatMap((score) => faultOf(score) ?? []);
    if (!values.length) continue;
    numbers[`${name}, median`] = roundTo(quantile(values, 0.5), 1);
    numbers[`${name}, worst`] = roundTo(quantile(values, 0.9), 1);
  }
  const flams = scores.flatMap(({ flam }) => flam ?? []);
  const apartMs = flams.flatMap(({ ms }) => (ms === undefined ? [] : Math.abs(ms)));
  if (apartMs.length) numbers['drums clear in both'] = apartMs.length;
  if (flams.length) {
    const tight = apartMs.filter((ms) => ms <= TIGHT_MS).length;
    if (apartMs.length) numbers['tight, %'] = roundTo((100 * tight) / apartMs.length, 0);
    // Songs that run apart have no clear strokes on the beats of the mix, just like songs without drums.
    numbers['tight of all overlaps, %'] = roundTo((100 * tight) / flams.length, 0);
    numbers['maybe half a beat off'] = flams.filter(
      ({ halfBeatPeak = 0 }) => halfBeatPeak > AUDIBLE_PEAK,
    ).length;
  }
  return numbers;
}

/** A line for each number, with a column for all mixes and one for each style. */
function print(scores: readonly MixScore[]): void {
  const groups = { all: [...scores], ...Object.groupBy(scores, ({ style }) => style) };
  const columns = Object.entries(groups).map(([name, some]) => [name, summary(some!)] as const);
  const line = (label: string) =>
    columns.filter(([, of]) => label in of).map(([name, of]) => [name, of[label]!] as const);
  const lines = Object.keys(columns[0]![1]).map((label) => [
    label,
    Object.fromEntries(line(label)),
  ]);
  console.table(Object.fromEntries(lines));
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
      const { from, to, startBar, seed, played, routines } = mix;
      pairs.push({
        ...{ from: from.id, to: to.id, startBar: Math.round(startBar) },
        ...{ seed, played, routines },
      });
    }
  return pairs;
}

/** What the DJ thought that its first mix would be like. */
function expectedDip(commands: readonly SoundCommand[], live: TrackAnalysis, next: TrackAnalysis) {
  const start = commands.find(({ type }) => type === 'play');
  const command = commands.find(({ type }) => type === 'mix');
  if (start?.type !== 'play' || command?.type !== 'mix') return undefined;
  const deckOf = ({ deck, segments }: DeckStart, analysis: TrackAnalysis): Deck => ({
    ...{ id: deck, analysis, entryBar: 0 },
    segments: [segments[0]!, ...segments.slice(1)],
  });
  const { mix } = command;
  return dipOf(mix, deckOf(start.start, live), deckOf(mix.incoming, next));
}

/** Without its recordings the band plays computed sounds and tells nobody, and the score would be of those. */
function checkKits({ plan }: Mix, played: readonly string[]): void {
  for (const genre of genresIn(plan)) {
    const file = KIT_FILES[genre]?.file;
    if (file && !played.includes(file)) throw new Error(`the band played ${genre} without its kit`);
  }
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
  { first, second, startBar, seed, played, routines, folder, out, name }: Render,
): Promise<MixScore> {
  // A whole number of phrases, so that the bars keep their places in them.
  const bar = PHRASE_BARS * Math.max(0, Math.floor((startBar - LEAD_BARS) / PHRASE_BARS));
  const { grid } = first.analysis;
  const cutS = Math.max(0, sourceAtBeat(grid, bar * grid.beatsPerBar) - 0.2);
  const live = cutAt(first.analysis, bar, cutS);
  const copy = (file: string, name: string, excerpt?: Excerpt) =>
    ffmpeg([
      ...audioInput(file, excerpt),
      ...['-map', '0:a:0', '-ar', String(RATE), '-y', join(folder, name)],
    ]);
  copy(first.file, 'from.flac', { from: cutS, to: cutS + 240 });
  // Whole, because some songs come in at their drop after four minutes.
  copy(second.file, 'to.flac');
  const request: SetOptions = {
    tracks: [
      { id: 'from', title: 'from', analysis: live, url: 'from.flac' },
      { id: 'to', title: 'to', analysis: second.analysis, url: 'to.flac' },
    ],
    durationS: Math.min(220, live.musicEndS + 45),
    ...{ ...STUDIO_OPTIONS, maxSoloBars: Infinity, preset: 'auto', seed, played, routines },
    bareDecks: true,
  };
  const raw = join(folder, 'raw.wav');
  const { commands, problems, kits } = await save(raw, () =>
    page.evaluate((o) => globalThis.harness.set('mix.wav', o), request),
  );
  const command = commands.find(({ type }) => type === 'mix');
  if (command?.type !== 'mix') throw new Error(`no mix ${JSON.stringify(problems)}`);
  checkKits(command.mix, kits);
  const wav = decodeWav(readFileSync(raw));
  const file = join(out, `${name}-${command.mix.plan.style}.wav`);
  writeFileSync(file, encodeWav(wav.slice(0, 2), RATE));
  // It says where our own band is alone, and which pads are lit.
  writeFileSync(file.replace(/wav$/, 'json'), JSON.stringify(command.mix));
  const expectedLu = expectedDip(commands, live, second.analysis);
  return {
    ...scoreMix(name, file, command.mix, raw, wav),
    ...(expectedLu !== undefined && { expectedLu: roundTo(expectedLu, 1) }),
  };
}

async function main(
  cache: string,
  out: string,
  options: { count: number; jobs: number; pairs?: string; songs?: string },
) {
  const library = readLibrary(cache, options.songs);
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
    const harness = await openHarness('public', folder);
    try {
      while (next < pairs.length) {
        const index = next++;
        const { from, to, ...rest } = pairs[index]!;
        const [first, second] = [songs.get(from), songs.get(to)];
        const name = String(index).padStart(3, '0');
        if (!first || !second || !existsSync(first.file) || !existsSync(second.file)) {
          console.error(`${name}: a song is missing`);
          continue;
        }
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
  print(done);
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      count: { type: 'string', default: '60' },
      jobs: { type: 'string', default: '6' },
      pairs: { type: 'string' },
      songs: { type: 'string' },
    },
  });
  const [cache, out] = positionals;
  if (!cache || !out)
    throw new Error('Use: npm run score-mixes -- bpm-cache.jsonl folder [--count 60] [--jobs 6]');
  const { count, jobs, ...rest } = values;
  await main(cache, out, { count: Number(count), jobs: Number(jobs), ...rest });
}
