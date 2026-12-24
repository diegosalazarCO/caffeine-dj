import { describe, expect, it } from 'vitest';
import type { Deck, Segment } from './deck.ts';
import { playedTrack, steadyTrack } from './fake-tracks.ts';
import { seededRandom } from './lib/random.ts';
import type { TrackAnalysis } from './track.ts';
import { warpOnto } from './warp.ts';

const onDeck = (analysis: TrackAnalysis, rate = 1): Deck => ({
  id: 'A',
  analysis,
  segments: [{ atS: 100, sourceS: 0, rate }],
  entryBar: 0,
});

/** The file times of a track's beats, read from the made-up track itself. */
const beatsOf = ({ grid }: TrackAnalysis, beats: number) =>
  Array.from(
    { length: beats },
    (_, beat) => grid.beatsS?.[beat] ?? grid.firstDownbeatS + (beat * 60) / grid.bpm,
  );

/**
 * When a deck that plays these segments reaches a second of its file. Worked out by moving a playhead
 * from segment to segment, as a stretch deck does, and not with the code under test.
 */
function arrivalS(segments: readonly Segment[], sourceS: number): number {
  let [atS, playhead, rate] = [segments[0]!.atS, segments[0]!.sourceS, segments[0]!.rate];
  for (const next of segments.slice(1)) {
    const reached = playhead + (next.atS - atS) * rate;
    if (reached >= sourceS) break;
    [atS, playhead, rate] = [next.atS, reached, next.rate];
  }
  return atS + (sourceS - playhead) / rate;
}

/**
 * Worst distance in ms between two beats that belong together. At double time every second beat of the
 * next track belongs in the middle between two of the live one.
 */
function worstMs(live: Deck, next: TrackAnalysis, segments: Segment[], beats: number, ratio = 1) {
  const [{ atS, sourceS, rate }] = live.segments;
  const heardLive = beatsOf(live.analysis, 16 + beats + 2)
    .slice(16)
    .map((beatS) => atS + (beatS - sourceS) / rate);
  const errors = beatsOf(next, beats * ratio + 1).map((beatS, i) => {
    const [before, share] = [Math.floor(i / ratio), (i / ratio) % 1];
    const expected = heardLive[before]! * (1 - share) + heardLive[before + 1]! * share;
    return Math.abs(arrivalS(segments, beatS) - expected);
  });
  return 1000 * Math.max(...errors);
}

const overlap = { liveBeat: 16, nextBeat: 0, beats: 64 } as const;

describe('a drummer who drifts by 2 %, over a 16 bar mix', () => {
  const seeds = Array.from({ length: 200 }, (_, i) => i + 1);
  const loose = { wander: 0.02, looseS: 0.005 };

  it.each([
    ['a drummer into a machine', true, false],
    ['a machine into a drummer', false, true],
    ['one drummer into another', true, true],
  ])('%s: every pair of beats within 5 ms', (_, liveIsPlayed, nextIsPlayed) => {
    const worst = seeds.map((seed) => {
      const random = seededRandom(seed);
      const live = onDeck(
        liveIsPlayed ? playedTrack(118, random, loose) : steadyTrack(118),
        1 + 0.02 * (random() - 0.5),
      );
      const next = nextIsPlayed ? playedTrack(121, random, loose) : steadyTrack(121);
      const segments = warpOnto(live, next.grid, { ...overlap, beatRatio: 1 });
      return worstMs(live, next, segments!, 64);
    });
    expect(Math.max(...worst)).toBeLessThan(5);
  });

  it('would flam without the beat map, so this test has teeth', () => {
    const live = onDeck(playedTrack(118, seededRandom(1)));
    const next = steadyTrack(121);
    const { beatsS: _, ...average } = live.analysis.grid;
    const blind = { ...live, analysis: { ...live.analysis, grid: average } };
    const segments = warpOnto(blind, next.grid, { ...overlap, beatRatio: 1 });
    expect(worstMs(live, next, segments!, 64)).toBeGreaterThan(50);
  });

  it.each([
    [0.5, 118, 61],
    [2, 61, 118],
  ] as const)('holds at beat ratio %d', (beatRatio, liveBpm, nextBpm) => {
    const random = seededRandom(3);
    const live = onDeck(playedTrack(liveBpm, random, loose));
    const next = playedTrack(nextBpm, random, loose);
    const segments = warpOnto(live, next.grid, { ...overlap, beatRatio })!;
    expect(worstMs(live, next, segments, 64, beatRatio)).toBeLessThan(5);
  });
});

it('gives two steady tracks a single rate', () => {
  const segments = warpOnto(
    onDeck(steadyTrack(124)),
    steadyTrack(128, { firstDownbeatS: 2 }).grid,
    {
      ...overlap,
      beatRatio: 1,
    },
  );
  expect(segments).toEqual([
    { atS: 100 + (16 * 60) / 124, sourceS: 2, rate: expect.closeTo(124 / 128, 9) },
  ]);
});

it('leaves the last bar’s tempo running where the mix ends', () => {
  const live = onDeck(playedTrack(118, seededRandom(4)));
  const segments = warpOnto(live, steadyTrack(120).grid, { ...overlap, beatRatio: 1 })!;
  const [from, to] = [live.analysis.grid.beatsS![76]!, live.analysis.grid.beatsS![80]!];
  const heardBpm = (4 * 60) / (to - from);
  expect(segments).toHaveLength(65);
  expect(segments.at(-1)).toEqual({
    atS: 100 + to,
    sourceS: 32,
    rate: expect.closeTo(heardBpm / 120, 9),
  });
});

it('gives up when a single beat needs more than 10 %, though the average is fine', () => {
  const beatsS = Array.from({ length: 129 }, (_, beat) => beat * 0.5);
  const stumble = beatsS.map((beatS, beat) => (beat > 40 ? beatS + 0.07 : beatS));
  const live = onDeck(steadyTrack(120, { bars: 32, beatsS: stumble }));
  expect(warpOnto(live, steadyTrack(120).grid, { ...overlap, beatRatio: 1 })).toBeNull();
  expect(
    warpOnto(live, steadyTrack(120).grid, { ...overlap, beats: 24, beatRatio: 1 }),
  ).not.toBeNull();
});
