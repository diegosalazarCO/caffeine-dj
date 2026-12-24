// Runs the beat analyser over songs whose answers are known, and says how often it is right.
//
//   npm run score-analyser -- /somewhere/truth.json [--jobs 2]
//
// The truth file is a JSON array with one `Truth` of analyser-metrics.ts per song: `file` (an absolute
// path), `group` and `source`, and whatever is known out of `bpm`, `beatsS`, `toleranceS`, `downbeatsS`,
// `beatsPerBar`, `camelot`, `musicEndS` and `beatless`. Songs with `beatsS` are judged beat by beat, songs
// with only a `bpm` by their tempo. Everything that came out is written beside it, to `truth.scores.json`.
//
// Keep the songs outside the repository: hardly any of them may be shared.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';
import { parentPort, Worker, workerData } from 'node:worker_threads';
import { decodeMono } from '../shared/ffmpeg.ts';
import { ANALYSIS_RATE, analyseMusic, type MusicFacts } from '../src/core/analysis.ts';
import { quantile, roundTo } from '../src/core/lib/stats.ts';
import { MIN_CONFIDENCE } from '../src/core/track.ts';
import { calibrate, scoreFacts, tally } from './analyser-metrics.ts';
import type { Count, Score, Truth } from './analyser-metrics.ts';

type Answer = { facts: MusicFacts; durationS: number; tookS: number } | { failure: string };

/** A song with everything that came out. A song that could not be analysed has only the failure. */
type Result = { truth: Truth } & (
  { failure: string } | { facts: MusicFacts; score: Score; tookS: number }
);

/** Tells a worker of ours from anything else that loads this file, such as a test. */
const WORKER = 'score-analyser';

function analyseFile(file: string): Answer {
  try {
    const mono = decodeMono(file, ANALYSIS_RATE);
    const startedMs = performance.now();
    const facts = analyseMusic(mono);
    const tookS = (performance.now() - startedMs) / 1000;
    return { facts, durationS: mono.length / ANALYSIS_RATE, tookS };
  } catch (error) {
    return { failure: String(error) };
  }
}

/** Answers in the order of the questions, from `jobs` workers that run `program` and answer each message with one. */
export async function askWorkers<Question, Answer>(
  { program, name, jobs }: { program: string; name: string; jobs: number },
  questions: readonly Question[],
  onProgress = (_done: number) => {},
): Promise<Answer[]> {
  const answers: Answer[] = [];
  let next = 0;
  let done = 0;
  const work = () =>
    new Promise<void>((resolve, reject) => {
      const worker = new Worker(new URL(program), { workerData: name });
      let index: number;
      const proceed = () => {
        index = next++;
        if (index < questions.length) worker.postMessage(questions[index]);
        else void worker.terminate().then(() => resolve());
      };
      worker.on('error', reject);
      worker.on('message', (answer: Answer) => {
        answers[index] = answer;
        onProgress(++done);
        proceed();
      });
      proceed();
    });
  await Promise.all(Array.from({ length: Math.min(jobs, questions.length) }, work));
  return answers;
}

export async function scoreSongs(
  truths: readonly Truth[],
  jobs: number,
  onProgress?: (done: number) => void,
): Promise<Result[]> {
  const answers = await askWorkers<string, Answer>(
    { program: import.meta.url, name: WORKER, jobs },
    truths.map(({ file }) => file),
    onProgress,
  );
  return answers.map((answer, i) => {
    const truth = truths[i]!;
    if ('failure' in answer) return { truth, ...answer };
    return { truth, ...answer, score: scoreFacts(truth, answer.facts, answer.durationS) };
  });
}

function printTable(rows: readonly (readonly string[])[]): void {
  const widths = rows[0]!.map((_, column) => Math.max(...rows.map((row) => row[column]!.length)));
  for (const row of rows)
    console.log(
      row
        .map((cell, column) => cell.padEnd(widths[column]!))
        .join('  ')
        .trimEnd(),
    );
}

const yesNo = (answer: boolean | undefined) => (answer === undefined ? '' : answer ? 'yes' : 'NO');
const share = ({ yes, of }: Count) =>
  of ? `${yes} of ${of} (${Math.round((100 * yes) / of)} %)` : '-';
const shortShare = ({ yes, of }: Count) => (of ? `${yes}/${of}` : '-');
const songName = ({ file }: Truth) => basename(file, extname(file));

const COLUMNS =
  'song|true bpm|bpm|tempo|usable|sure|median ms|95% ms|bar off|metre|starts at bar|key|end off s|took s|problems';

function songRow(result: Result): string[] {
  const { truth } = result;
  const name = `${truth.group}/${songName(truth).slice(0, 40)}`;
  if ('failure' in result)
    return [name, ...COLUMNS.split('|').slice(2).fill(''), result.failure.split('\n')[0]!];
  const { score, facts, tookS } = result;
  const { beatErrorMs, barOffBeats, startBars, musicEndErrorS } = score;
  const number = (value: number | undefined, digits = 0) =>
    value === undefined ? '' : value.toFixed(digits);
  return [
    name,
    number(truth.bpm, 2),
    number(facts.grid.bpm, 2),
    score.tempo ?? '',
    yesNo(score.usable),
    number(score.confidence, 2),
    number(beatErrorMs?.median),
    number(beatErrorMs?.p95),
    barOffBeats === 0 ? 'right' : Number.isNaN(barOffBeats) ? 'between' : number(barOffBeats),
    yesNo(score.metreRight),
    number(startBars, 1),
    score.key ?? '',
    number(musicEndErrorS, 1),
    number(tookS, 1),
    score.problems.join(', '),
  ];
}

function printSummary(results: readonly Result[]): void {
  const scored = results.filter((result) => 'score' in result);
  const rows = [...new Set(results.map(({ truth }) => truth.group)), 'all'].map((group) => {
    const all = tally(
      scored
        .filter(({ truth }) => group === 'all' || truth.group === group)
        .map(({ score }) => score),
    );
    const { exact, half, double, third, triple, wrong } = all.tempo;
    const counts = [all.usable, all.usableBars, all.barRight, all.metreRight, all.musicEndRight];
    const keys = [all.key.exact, all.key.relative, all.key.fifth, all.key.other, all.key.none];
    return [
      group,
      String(all.songs),
      ...counts.map(shortShare),
      [exact, half + double, third + triple, wrong].join(' / '),
      keys.join(' / '),
    ];
  });
  printTable([
    [
      ...['group', 'songs', 'usable', 'and bars', 'bars', 'metre', 'end'],
      'tempo exact / octave / three / wrong',
      'key exact / relative / fifth / other / none',
    ],
    ...rows,
  ]);

  const { trusted, doubted, beatless, tenths } = calibrate(scored.map(({ score }) => score));
  console.log(`\nOf the answers above ${MIN_CONFIDENCE}, usable:  ${share(trusted)}`);
  console.log(`Of the usable answers, doubted:  ${share(doubted)}`);
  console.log(`Of the songs without a beat, doubted:  ${share(beatless)}`);
  console.log('Usable by confidence:');
  for (const [tenth, count] of tenths.entries())
    if (count.of) console.log(`  from ${(tenth / 10).toFixed(1)}  ${share(count)}`);

  const list = (title: string, wanted: readonly Result[]) => {
    if (wanted.length)
      console.log(`${title}:  ${wanted.map(({ truth }) => songName(truth)).join(', ')}`);
  };
  const isSure = ({ score }: { score: Score }) => score.confidence >= MIN_CONFIDENCE;
  list(
    '\nWrong but sure',
    scored.filter((result) => isSure(result) && !result.score.usable),
  );
  list(
    'Right but doubted',
    scored.filter((result) => !isSure(result) && result.score.usable),
  );
  list(
    'With problems',
    scored.filter(({ score }) => score.problems.length),
  );
  list(
    'Failed',
    results.filter((result) => 'failure' in result),
  );

  const starts = scored.map(({ score }) => score.startBars).filter((bars) => bars !== undefined);
  const early = starts.filter((bars) => bars < -0.5).length;
  const late = starts.filter((bars) => bars > 4.5).length;
  console.log(
    `First downbeat:  ${early} before the first known one, ${late} more than 4 bars after it, of ${starts.length}`,
  );
  const took = scored.map(({ tookS }) => tookS);
  console.log(
    `Seconds per song:  ${roundTo(quantile(took, 0.5), 1)} typical, ${roundTo(Math.max(...took), 1)} at most`,
  );
}

if (workerData === WORKER) {
  parentPort?.on('message', (file: string) => parentPort!.postMessage(analyseFile(file)));
} else if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { jobs: { type: 'string', default: '2' } },
  });
  const [truthFile] = positionals;
  if (!truthFile) {
    console.error('Usage: npm run score-analyser -- <truth.json> [--jobs 2]');
    process.exit(1);
  }
  const truths: Truth[] = JSON.parse(readFileSync(truthFile, 'utf8'));
  const results = await scoreSongs(truths, Number(values.jobs), (done) =>
    process.stderr.write(`\r${done} of ${truths.length}`),
  );
  console.error();
  printTable([COLUMNS.split('|'), ...results.map(songRow)]);
  console.log();
  printSummary(results);
  writeFileSync(truthFile.replace(/(\.json)?$/, '.scores.json'), JSON.stringify(results, null, 1));
}
