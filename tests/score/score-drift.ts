// Says how often the analyser is right about bands. Nobody knows the beats of a real one, so songs of a machine are
// played as by a band: their tempo wanders like that of the library's bands, and no stroke falls exactly on its beat.
//
//   npm run score-drift -- ~/DJ-Crates/bpm-cache.jsonl [--count 120] [--seed 1] [--jobs 3]
//
// It prints counts and no names. The notes move with the tempo, so the key means nothing here.
import { parseArgs } from 'node:util';
import { parentPort, workerData } from 'node:worker_threads';
import { areHit, beatErrors, scoreFacts } from '../../scripts/analyser-metrics.ts';
import { askWorkers } from '../../scripts/score-analyser.ts';
import { decodeMono } from '../../shared/ffmpeg.ts';
import { ANALYSIS_RATE, analyseMusic, type MusicFacts } from '../../src/core/analysis.ts';
import { genreOf } from '../../src/core/genre.ts';
import { beatAtSource, LINE_BARS, sourceAtBeat, wholeBars } from '../../src/core/grid.ts';
import { drawnInTurn, seededRandom } from '../../src/core/lib/random.ts';
import { valueAtIndex } from '../../src/core/lib/series.ts';
import { movingMean } from '../../src/core/lib/signal.ts';
import { quantile } from '../../src/core/lib/stats.ts';
import { hasClearBeat, type BeatGrid } from '../../src/core/track.ts';
import { readLibrary, type Song } from './simulate.ts';

/** Tells a worker of ours from anything else that loads this file. */
const WORKER = 'score-drift';
/** A fixed tempo this sure is taken for the truth. */
const CERTAIN = 0.9;
/** A shorter map says little about how a band keeps its tempo. */
const FEWEST_BEATS = 200;
/** Every stroke is early or late by up to this much. */
const LOOSE_S = 0.01;
/** The longest mix, and the part of a song that our own band plays along with. */
const MIX_BARS = 16;
const BAND_BARS = 4;

interface Drifting {
  readonly file: string;
  /** The beats in the file. */
  readonly grid: BeatGrid;
  /** Where a listener would count them instead, and where they are played. */
  readonly beatsS: readonly number[];
  readonly strokesS: readonly number[];
}

/** What came out for one song. A place is right when nearly all of its beats are. */
interface Judged {
  readonly sure: boolean;
  readonly wholeSong: boolean;
  readonly comingIn: boolean;
  readonly leaving: boolean;
  readonly underOurBand: boolean;
}

/** How long every beat of a band lasts. 1 is usual. Smooth, because its map can slip. */
function tempoOf(beatsS: readonly number[]): number[] {
  const lengths = beatsS.slice(1).map((atS, i) => atS - beatsS[i]!);
  const usual = quantile(lengths, 0.5);
  const curve = Float64Array.from(lengths, (length) => length / usual);
  return [...movingMean(movingMean(curve, 4), 4)];
}

/** As many songs of each genre, as far as there are so many, and for each the tempo of some band. */
function chooseSongs(library: readonly Song[], count: number, seed: number): Drifting[] {
  const random = seededRandom(seed);
  const shuffled = drawnInTurn(library, () => 1, random);
  const tempos = shuffled
    .map(({ analysis: { grid } }) => (grid.byMachine ? [] : (grid.beatsS ?? [])))
    .filter(({ length }) => length > FEWEST_BEATS)
    .map(tempoOf);
  const machines = shuffled.filter(
    ({ analysis: { grid } }) => !grid.beatsS && grid.confidence >= CERTAIN,
  );
  const genres = Object.values(Object.groupBy(machines, ({ analysis }) => `${genreOf(analysis)}`));
  return genres
    .flatMap((songs) => songs!.slice(0, Math.ceil(count / genres.length)))
    .map(({ file, analysis }, i) => {
      const { grid } = analysis;
      const beats = wholeBars(analysis) * grid.beatsPerBar;
      const tempo = tempos[i % tempos.length]!;
      const beatsS = [grid.firstDownbeatS];
      for (let beat = 0; beat < beats; beat++) {
        const length = valueAtIndex(tempo, (beat / beats) * (tempo.length - 1));
        beatsS.push(beatsS[beat]! + (length * 60) / grid.bpm);
      }
      const strokesS = beatsS.map((atS) => atS + LOOSE_S * (2 * random() - 1));
      return { file, grid, beatsS, strokesS };
    });
}

/** Plays the file faster and slower, so that its beats fall on the strokes. */
function play({ file, grid, strokesS }: Drifting): Float32Array {
  const mono = decodeMono(file, ANALYSIS_RATE);
  const played = { ...grid, beatsS: strokesS };
  const length = Math.ceil((strokesS.at(-1)! + 1) * ANALYSIS_RATE);
  return Float32Array.from({ length }, (_, i) => {
    const at = sourceAtBeat(grid, beatAtSource(played, i / ANALYSIS_RATE)) * ANALYSIS_RATE;
    const before = Math.floor(at);
    const [a, b] = [mono[before] ?? 0, mono[before + 1] ?? 0];
    return a + (at - before) * (b - a);
  });
}

function judge({ file, beatsS }: Drifting, facts: MusicFacts): Judged {
  const { grid, cues = {}, musicEndS } = facts;
  const truth = { file, beatsS, group: 'drift', source: 'made' };
  const { usable = false, tempo = 'wrong' } = scoreFacts(truth, facts, musicEndS);
  const barOf = (atS: number) => beatAtSource(grid, atS) / grid.beatsPerBar;
  const isRight = (from: number, to: number) => {
    const early = 0.5 / grid.beatsPerBar;
    const inside = beatsS.filter((atS) => barOf(atS) >= from - early && barOf(atS) < to - early);
    return inside.length > 0 && areHit(beatErrors(inside, grid, tempo));
  };
  const bars = Math.floor(barOf(musicEndS));
  const { mixInBar = 0, mixOutBar = Math.max(0, bars - MIX_BARS) } = cues;
  const { outroBar = bars, clearUntilBar = bars } = cues;
  const silentBar = LINE_BARS * Math.floor(Math.min(bars, outroBar, clearUntilBar) / LINE_BARS);
  return {
    sure: hasClearBeat(facts),
    wholeSong: usable,
    comingIn: isRight(mixInBar, mixInBar + MIX_BARS),
    leaving: isRight(mixOutBar, mixOutBar + MIX_BARS),
    underOurBand: isRight(silentBar - BAND_BARS, silentBar),
  };
}

function countsOf(songs: readonly Judged[]) {
  const count = (is: (song: Judged) => boolean) => songs.filter(is).length;
  return {
    songs: songs.length,
    'right all through': count(({ wholeSong }) => wholeSong),
    'coming in': count(({ comingIn }) => comingIn),
    leaving: count(({ leaving }) => leaving),
    both: count(({ comingIn, leaving }) => comingIn && leaving),
    'under our band': count(({ underOurBand }) => underOurBand),
  };
}

if (workerData === WORKER) {
  parentPort!.on('message', (song: Drifting) =>
    parentPort!.postMessage(judge(song, analyseMusic(play(song)))),
  );
} else if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      count: { type: 'string', default: '120' },
      seed: { type: 'string', default: '1' },
      jobs: { type: 'string', default: '3' },
    },
  });
  const [cache] = positionals;
  if (!cache) throw new Error('Use: npm run score-drift -- bpm-cache.jsonl [--count 120]');
  const songs = chooseSongs(readLibrary(cache), Number(values.count), Number(values.seed));
  const judged = await askWorkers<Drifting, Judged>(
    { program: import.meta.url, name: WORKER, jobs: Number(values.jobs) },
    songs,
    (done) => process.stderr.write(`\r${done} of ${songs.length}`),
  );
  console.error();
  console.table({
    sure: countsOf(judged.filter(({ sure }) => sure)),
    doubted: countsOf(judged.filter(({ sure }) => !sure)),
  });
}
