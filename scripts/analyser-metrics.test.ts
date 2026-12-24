import { describe, expect, it } from 'vitest';
import type { MusicFacts } from '../src/core/analysis.ts';
import { playedTrack, steadyTrack } from '../src/core/fake-tracks.ts';
import { seededRandom } from '../src/core/lib/random.ts';
import { sourceAtBeat } from '../src/core/grid.ts';
import type { BeatGrid } from '../src/core/track.ts';
import { calibrate, keyVerdict, scoreFacts, tally, type Truth } from './analyser-metrics.ts';

const BEATS = 256;
const DURATION_S = 400;

/** What is true of a song that has this grid. */
function truthOf(grid: BeatGrid, facts: Partial<Truth> = {}): Truth {
  const beatsS = Array.from({ length: BEATS + 1 }, (_, beat) => sourceAtBeat(grid, beat));
  return {
    file: '/song.flac',
    bpm: (BEATS * 60) / (beatsS.at(-1)! - beatsS[0]!),
    beatsS,
    downbeatsS: beatsS.filter((_, beat) => beat % grid.beatsPerBar === 0),
    beatsPerBar: grid.beatsPerBar,
    camelot: '8A',
    musicEndS: beatsS.at(-1)! + 1,
    group: 'test',
    source: 'made up',
    ...facts,
  };
}

/** An analyser that knows the truth, but for what it is told to get wrong. */
function answer(truth: Truth, wrong: Partial<BeatGrid> = {}, facts: Partial<MusicFacts> = {}) {
  return scoreFacts(
    truth,
    {
      musicEndS: truth.musicEndS!,
      key: { camelot: truth.camelot!, confidence: 0.9 },
      cues: { mixInBar: 8, dropBar: 16, mixOutBar: 48 },
      ...facts,
      grid: {
        bpm: truth.bpm!,
        firstDownbeatS: truth.downbeatsS![0]!,
        confidence: 0.9,
        beatsPerBar: truth.beatsPerBar!,
        feel: 'straight',
        ...wrong,
      },
    },
    DURATION_S,
  );
}

const steady = truthOf(steadyTrack(120, { firstDownbeatS: 0.4 }).grid);
const human = truthOf(playedTrack(100, seededRandom(7), { wander: 0.03 }).grid);

describe('a perfect analyser', () => {
  it('is right about everything in a steady song', () => {
    const score = answer(steady);
    expect(score).toMatchObject({
      usable: true,
      tempo: 'exact',
      barOffBeats: 0,
      metreRight: true,
      startBars: 0,
      key: 'exact',
      musicEndErrorS: 0,
      problems: [],
    });
    expect(score.beatErrorMs!.p95).toBeCloseTo(0);
  });

  it('is right about a song without a click when it hands over a map', () => {
    expect(answer(human, { beatsS: human.beatsS! })).toMatchObject({
      usable: true,
      tempo: 'exact',
      barOffBeats: 0,
      problems: [],
    });
  });

  it('may count in half or in double time', () => {
    const half = human.beatsS!.filter((_, beat) => beat % 2 === 0);
    const halfTime = answer(human, { beatsS: half, bpm: human.bpm! / 2 });
    expect(halfTime).toMatchObject({ usable: true, tempo: 'half', barOffBeats: 0 });
    expect(answer(steady, { bpm: 240 })).toMatchObject({
      usable: true,
      tempo: 'double',
      barOffBeats: 0,
    });
  });

  it('is right in 6/8, where a written bar has two of its beats', () => {
    const everySecond = steady.beatsS!.filter((_, beat) => beat % 2 === 0);
    const sixEight = { ...steady, downbeatsS: everySecond };
    expect(answer(sixEight).barOffBeats).toBe(0);
    expect(answer(sixEight, { firstDownbeatS: everySecond[1]! }).barOffBeats).toBe(0);
    expect(answer(sixEight, { firstDownbeatS: steady.beatsS![1]! }).barOffBeats).toBe(1);
  });
});

describe('a wrong analyser', () => {
  it('cannot use a tempo that is off by one percent, or in the wrong ratio', () => {
    for (const bpm of [121.2, 90, 160, 180])
      expect(answer(steady, { bpm })).toMatchObject({ usable: false, tempo: 'wrong' });
    expect(answer(steady, { bpm: 360 })).toMatchObject({ usable: false, tempo: 'triple' });
    expect(answer(steady, { bpm: 40 })).toMatchObject({ usable: false, tempo: 'third' });
  });

  it('is caught when the right tempo falls between the beats', () => {
    const score = answer(steady, { firstDownbeatS: 0.65 });
    expect(score).toMatchObject({ usable: false, tempo: 'exact', barOffBeats: NaN });
    expect(score.beatErrorMs!.median).toBeCloseTo(250);
  });

  it('is caught when one steady tempo stands for a human drummer', () => {
    expect(answer(human)).toMatchObject({ usable: false, tempo: 'exact' });
  });

  it('is told by how many beats the bar line is off', () => {
    const late = answer(steady, { firstDownbeatS: steady.beatsS![6]! });
    expect(late).toMatchObject({ usable: true, barOffBeats: 2, startBars: 1.5 });
  });

  it('is judged by most of the bar lines when they move halfway', () => {
    const beats = steady.beatsS!;
    const moved = beats.filter((_, beat) => (beat < 80 ? beat % 4 === 0 : beat % 4 === 2));
    expect(answer({ ...steady, downbeatsS: moved }).barOffBeats).toBe(2);
  });

  it('is caught with a map that no song can have', () => {
    const map = human.beatsS!;
    const problems = (beatsS: readonly number[]) => answer(human, { beatsS }).problems;
    expect(problems(map.with(5, map[4]!))).toContain('beat map does not rise');
    expect(problems(map.toSpliced(20, 4))).toContain('beat map has a gap or a double beat');
    expect(problems(map.slice(4))).toContain('beat map does not start on the downbeat');
    expect(problems(map.slice(0, 100))).toContain('beat map ends early');
  });

  it('is caught with facts that lie outside the song', () => {
    const problems = (facts: Partial<MusicFacts>) => answer(steady, {}, facts).problems;
    expect(problems({ cues: { mixOutBar: 65 } })).toEqual(['cue outside the song']);
    expect(problems({ cues: { mixInBar: 40, mixOutBar: 8 } })).toEqual(['cues out of order']);
    expect(problems({ musicEndS: DURATION_S + 9 })).toEqual(['music ends outside the file']);
    expect(answer(steady, { bpm: NaN })).toMatchObject({ usable: false, tempo: 'wrong' });
  });
});

it('forgives what the traced beats of a recording may be off by', () => {
  const late = { firstDownbeatS: steady.downbeatsS![0]! + 0.04 };
  expect(answer(steady, late).usable).toBe(false);
  expect(answer({ ...steady, toleranceS: 0.03 }, late).usable).toBe(true);
});

it('judges a song with only a tempo by its tempo', () => {
  const { file, group, source } = steady;
  const truth = { file, group, source, bpm: 120 };
  const score = (bpm: number) =>
    scoreFacts(truth, { musicEndS: 99, grid: { ...steadyTrack(bpm).grid } }, 100);
  expect(score(60.2)).toMatchObject({ usable: true, tempo: 'half' });
  expect(score(80)).toMatchObject({ usable: false, tempo: 'wrong' });
  expect(score(120).beatErrorMs).toBeUndefined();
});

it('compares keys by their distance on the wheel', () => {
  const verdicts = ['8A', '8B', '9A', '7A', '7B', '2A', undefined].map((key) =>
    keyVerdict('8A', key),
  );
  expect(verdicts).toEqual(['exact', 'relative', 'fifth', 'fifth', 'other', 'other', 'none']);
  expect(keyVerdict('12B', '1B')).toBe('fifth');
});

it('counts how often it is right, and whether it knows', () => {
  const beatless: Truth = { file: '/rain.flac', beatless: true, group: 'test', source: 'made up' };
  const rain = (confidence: number) =>
    scoreFacts(beatless, { musicEndS: 99, grid: steadyTrack(120, { confidence }).grid }, 100);
  const songs = [
    answer(steady),
    answer(steady, { confidence: 0.2 }),
    answer(steady, { bpm: 90, confidence: 1 }),
    answer(steady, { firstDownbeatS: steady.beatsS![1]! }),
    rain(0.1),
    rain(0.6),
  ];
  expect(tally(songs)).toMatchObject({
    songs: 6,
    usable: { yes: 3, of: 4 },
    usableBars: { yes: 2, of: 4 },
    tempo: { exact: 3, wrong: 1 },
    metreRight: { yes: 4, of: 4 },
    key: { exact: 4, none: 0 },
  });
  const { trusted, doubted, beatless: quiet, tenths } = calibrate(songs);
  expect(trusted).toEqual({ yes: 2, of: 4 });
  expect(doubted).toEqual({ yes: 1, of: 3 });
  expect(quiet).toEqual({ yes: 1, of: 2 });
  expect(tenths[9]).toEqual({ yes: 2, of: 3 });
  expect(tenths[2]).toEqual({ yes: 1, of: 1 });
});
