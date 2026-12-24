// Judges what the beat analyser says about a song whose answers are known.
import type { MusicFacts } from '../src/core/analysis.ts';
import { beatAtSource, sourceAtBeat } from '../src/core/grid.ts';
import { keysClash } from '../src/core/key.ts';
import { quantile } from '../src/core/lib/stats.ts';
import { MIN_CONFIDENCE, type BeatsPerBar } from '../src/core/track.ts';

/** What is known about a song. Times are seconds in the file. */
export interface Truth {
  /** Absolute path. */
  readonly file: string;
  /** For a song whose tempo moves, the average. */
  readonly bpm?: number;
  /** One entry per beat, from the first to the last. In 6/8 a beat is a dotted quarter. */
  readonly beatsS?: readonly number[];
  /** How far those beats may be off, where they were traced in a recording made without a click. */
  readonly toleranceS?: number;
  /** The written bar lines. In 6/8 there are two to every four beats, and a grid may use either. */
  readonly downbeatsS?: readonly number[];
  readonly beatsPerBar?: BeatsPerBar;
  readonly camelot?: string;
  readonly musicEndS?: number;
  /** There is no beat to find, so the right answer is doubt. */
  readonly beatless?: true;
  readonly group: string;
  /** Where the song and what is known about it come from. */
  readonly source: string;
}

export type TempoVerdict = 'exact' | 'half' | 'double' | 'third' | 'triple' | 'wrong';
export type KeyVerdict = 'exact' | 'relative' | 'fifth' | 'other' | 'none';

/** A fact that the truth does not hold is left out. */
export interface Score {
  /**
   * The beats can be mixed on. Half and double time count, because the app mixes at either. Left out for
   * a song without a beat.
   */
  readonly usable?: boolean;
  readonly confidence: number;
  readonly tempo?: TempoVerdict;
  /** From the true beats to the grid. */
  readonly beatErrorMs?: { readonly median: number; readonly p95: number };
  /** True beats from the last true bar line to the grid's. 0 is right, NaN is between the beats. */
  readonly barOffBeats?: number;
  readonly metreRight?: boolean;
  /** True bars from the first true bar line to the first downbeat. Below 0 is before the first one known. */
  readonly startBars?: number;
  readonly key?: KeyVerdict;
  readonly musicEndErrorS?: number;
  /** What can be seen to be wrong without knowing the song. */
  readonly problems: readonly string[];
}

const TEMPO_TOLERANCE = 0.005;
const BEAT_TOLERANCE_S = 0.025;
const BAR_TOLERANCE_S = 0.07;
/** Share of the true beats that a usable grid has to hit. */
const HIT_SHARE = 0.95;

const RATIOS = { exact: 1, half: 1 / 2, double: 2, third: 1 / 3, triple: 3 } as const;

export function scoreFacts(truth: Truth, facts: MusicFacts, durationS: number): Score {
  const { grid } = facts;
  const { beatsS, downbeatsS, camelot, musicEndS } = truth;
  const tempo = tempoVerdict(truth, facts);
  const errorsS = beatsS && tempo && beatErrors(beatsS, grid, tempo);
  const octave = tempo === 'exact' || tempo === 'half' || tempo === 'double';
  return {
    ...(!truth.beatless && {
      usable: octave && (!errorsS || areHit(errorsS, truth.toleranceS)),
    }),
    confidence: grid.confidence,
    problems: findProblems(facts, durationS),
    ...(tempo && { tempo }),
    ...(errorsS && {
      beatErrorMs: { median: 1000 * quantile(errorsS, 0.5), p95: 1000 * quantile(errorsS, 0.95) },
    }),
    ...(beatsS && downbeatsS && { barOffBeats: barOffset(beatsS, downbeatsS, grid, tempo) }),
    ...(truth.beatsPerBar && { metreRight: grid.beatsPerBar === truth.beatsPerBar }),
    ...(downbeatsS && {
      startBars: (grid.firstDownbeatS - downbeatsS[0]!) / (downbeatsS[1]! - downbeatsS[0]!),
    }),
    ...(camelot && { key: keyVerdict(camelot, facts.key?.camelot) }),
    ...(musicEndS !== undefined && { musicEndErrorS: facts.musicEndS - musicEndS }),
  };
}

/** Compares over the whole song where the beats are known, so that it does not matter what a grid averages. */
function tempoVerdict({ bpm, beatsS }: Truth, { grid }: MusicFacts): TempoVerdict | undefined {
  if (!beatsS && !bpm) return undefined;
  const ratio = beatsS
    ? (beatAtSource(grid, beatsS.at(-1)!) - beatAtSource(grid, beatsS[0]!)) / (beatsS.length - 1)
    : grid.bpm / bpm!;
  const match = Object.entries(RATIOS).find(
    ([, wanted]) => Math.abs(ratio / wanted - 1) <= TEMPO_TOLERANCE,
  );
  return (match?.[0] as TempoVerdict | undefined) ?? 'wrong';
}

/** Whether a grid that is so far from some true beats can be mixed on there. */
export function areHit(errorsS: readonly number[], toleranceS = 0): boolean {
  const hits = errorsS.filter((errorS) => errorS <= BEAT_TOLERANCE_S + toleranceS);
  return hits.length >= HIT_SHARE * errorsS.length;
}

/** A grid in half time has only every second beat, and is held to the middle between two as well. */
export function beatErrors(
  beatsS: readonly number[],
  grid: MusicFacts['grid'],
  tempo: TempoVerdict,
): number[] {
  const step = tempo === 'half' || tempo === 'third' ? RATIOS[tempo] : 1;
  return beatsS.map((beatS) => {
    const nearest = Math.round(beatAtSource(grid, beatS) / step) * step;
    return Math.abs(sourceAtBeat(grid, nearest) - beatS);
  });
}

/** Looks at every bar line of the grid and returns the commonest answer. */
function barOffset(
  beatsS: readonly number[],
  downbeatsS: readonly number[],
  grid: MusicFacts['grid'],
  tempo: TempoVerdict | undefined,
): number {
  // In double time every second bar line falls in the middle of a true bar, and phrases start on the others.
  const barBeats = grid.beatsPerBar * (tempo === 'double' ? 2 : 1);
  const counts = new Map<number, number>();
  const firstBar = Math.max(
    0,
    Math.ceil(beatAtSource(grid, downbeatsS[0]! - BAR_TOLERANCE_S) / barBeats),
  );
  for (let bar = firstBar; ; bar++) {
    const lineS = sourceAtBeat(grid, bar * barBeats);
    if (!(lineS <= beatsS.at(-1)! + BAR_TOLERANCE_S)) break;
    const beatS = closest(beatsS, lineS);
    const barS = downbeatsS.findLast((downbeatS) => downbeatS <= beatS + BAR_TOLERANCE_S);
    const offset =
      Math.abs(beatS - lineS) > BAR_TOLERANCE_S || barS === undefined
        ? NaN
        : beatsS.indexOf(beatS) - beatsS.indexOf(closest(beatsS, barS));
    counts.set(offset, (counts.get(offset) ?? 0) + 1);
  }
  return [...counts].reduce((a, b) => (b[1] > a[1] ? b : a), [NaN, 0])[0];
}

function closest(timesS: readonly number[], atS: number): number {
  return timesS.reduce((a, b) => (Math.abs(b - atS) < Math.abs(a - atS) ? b : a));
}

export function keyVerdict(truth: string, answer: string | undefined): KeyVerdict {
  if (!answer) return 'none';
  if (answer === truth) return 'exact';
  const [a, b] = [truth, answer].map((camelot) => ({ camelot, confidence: 1 }));
  if (keysClash(a, b)) return 'other';
  return parseInt(answer) === parseInt(truth) ? 'relative' : 'fifth';
}

function findProblems({ grid, cues, musicEndS }: MusicFacts, durationS: number): string[] {
  const { bpm, confidence, firstDownbeatS, beatsS, beatsPerBar } = grid;
  const problems: string[] = [];
  const check = (fine: boolean, problem: string) => {
    if (!fine) problems.push(problem);
  };
  check(bpm > 0 && bpm < Infinity, 'no tempo');
  check(confidence >= 0 && confidence <= 1, 'confidence outside 0 to 1');
  check(musicEndS > 0 && musicEndS <= durationS + 0.1, 'music ends outside the file');
  check(firstDownbeatS >= 0 && firstDownbeatS < musicEndS, 'first downbeat outside the music');

  if (beatsS) {
    const averageS = (beatsS.at(-1)! - beatsS[0]!) / (beatsS.length - 1);
    const gapsS = beatsS.slice(1).map((beatS, i) => beatS - beatsS[i]!);
    check(
      gapsS.every((gapS) => gapS > 0),
      'beat map does not rise',
    );
    check(
      gapsS.every((gapS) => gapS > averageS / 2 && gapS < averageS * 2),
      'beat map has a gap or a double beat',
    );
    check(Math.abs(beatsS[0]! - firstDownbeatS) < 0.001, 'beat map does not start on the downbeat');
    check(Math.abs((averageS * bpm) / 60 - 1) < TEMPO_TOLERANCE, 'tempo is not that of the map');
    check(beatsS.at(-1)! <= durationS + averageS, 'beat map runs past the file');
    check(beatsS.at(-1)! > musicEndS - 32 * averageS, 'beat map ends early');
  }

  const bars = beatAtSource(grid, musicEndS) / beatsPerBar;
  const { mixInBar, dropBar, mixOutBar } = cues ?? {};
  const given = [mixInBar, dropBar, mixOutBar].filter((bar) => bar !== undefined);
  check(
    given.every((bar) => Number.isInteger(bar) && bar >= 0 && bar < bars),
    'cue outside the song',
  );
  check(
    [mixInBar, dropBar].every((bar) => (bar ?? 0) < (mixOutBar ?? Infinity)),
    'cues out of order',
  );
  return problems;
}

/** How many of the songs where the question makes sense get a yes. */
export interface Count {
  readonly yes: number;
  readonly of: number;
}

function count(answers: readonly (boolean | undefined)[]): Count {
  const given = answers.filter((answer) => answer !== undefined);
  return { yes: given.filter(Boolean).length, of: given.length };
}

export interface Tally {
  readonly songs: number;
  readonly usable: Count;
  /** Usable, and the bar lines are right as well. */
  readonly usableBars: Count;
  readonly barRight: Count;
  readonly metreRight: Count;
  /** Within a second. */
  readonly musicEndRight: Count;
  readonly tempo: Readonly<Record<TempoVerdict, number>>;
  readonly key: Readonly<Record<KeyVerdict, number>>;
}

export function tally(scores: readonly Score[]): Tally {
  const ask = (question: (score: Score) => boolean | undefined) => count(scores.map(question));
  const spread = <Name extends string>(
    names: readonly Name[],
    pick: (score: Score) => Name | undefined,
  ) =>
    Object.fromEntries(
      names.map((name) => [name, scores.filter((score) => pick(score) === name).length]),
    ) as Record<Name, number>;
  const barRight = ({ barOffBeats }: Score) =>
    barOffBeats === undefined ? undefined : barOffBeats === 0;
  return {
    songs: scores.length,
    usable: ask(({ usable }) => usable),
    usableBars: ask((score) => barRight(score) && score.usable),
    barRight: ask(barRight),
    metreRight: ask(({ metreRight }) => metreRight),
    musicEndRight: ask(({ musicEndErrorS }) =>
      musicEndErrorS === undefined ? undefined : Math.abs(musicEndErrorS) <= 1,
    ),
    tempo: spread(['exact', 'half', 'double', 'third', 'triple', 'wrong'], ({ tempo }) => tempo),
    key: spread(['exact', 'relative', 'fifth', 'other', 'none'], ({ key }) => key),
  };
}

export interface Calibration {
  /** Of the answers that the DJ would trust, those that are usable. */
  readonly trusted: Count;
  /** Of the usable answers, those that the DJ would throw away. */
  readonly doubted: Count;
  /** Of the songs without a beat, those that are rightly doubted. */
  readonly beatless: Count;
  /** Songs with a confidence from 0 to 0.1, from 0.1 to 0.2 and so on, and how many are usable. */
  readonly tenths: readonly Count[];
}

export function calibrate(scores: readonly Score[]): Calibration {
  const isDoubted = ({ confidence }: Score) => !(confidence >= MIN_CONFIDENCE);
  const usable = (among: readonly Score[]) => count(among.map((score) => score.usable ?? false));
  return {
    trusted: usable(scores.filter((score) => !isDoubted(score))),
    doubted: count(scores.filter((score) => score.usable).map(isDoubted)),
    beatless: count(scores.filter((score) => score.usable === undefined).map(isDoubted)),
    tenths: Array.from({ length: 10 }, (_, tenth) =>
      usable(scores.filter(({ confidence }) => Math.min(9, Math.floor(confidence * 10)) === tenth)),
    ),
  };
}
