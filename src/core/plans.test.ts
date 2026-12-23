import { describe, expect, it } from 'vitest';
import { HPF_OFF_HZ, KILL_DB, laneAt, NEUTRAL, type Lane, type Plan } from './plan.ts';
import {
  blend,
  brakeCut,
  dropCut,
  echo,
  echoCut,
  echoFade,
  glitch,
  relay,
  safeFade,
  sinkFade,
  sweep,
} from './plans.ts';

const lengths = [8, 16] as const;
const metres = [3, 4] as const;
const all: Plan[] = [
  dropCut,
  ...[safeFade, echoFade, sinkFade],
  ...metres.flatMap((beatsPerBar) => [brakeCut(beatsPerBar), echoCut(beatsPerBar)]),
  ...lengths.flatMap((bars) =>
    metres.flatMap((beatsPerBar) => [
      blend(bars, beatsPerBar),
      relay(bars, beatsPerBar),
      echo(bars, beatsPerBar),
      sweep(bars, beatsPerBar),
      glitch(bars, beatsPerBar, 'straight'),
      glitch(bars, beatsPerBar, 'triplet'),
    ]),
  ),
];
const lanes = Object.keys(NEUTRAL) as Lane[];

/** One value per bar line, the last one at T1. */
const row = (plan: Plan, side: 'outgoing' | 'incoming', lane: Lane) =>
  Array.from({ length: 9 }, (_, bar) => laneAt(plan, side, lane, (bar * plan.beats) / 8));

const roughly = (values: number[], digits = 2) =>
  values.map((value) => expect.closeTo(value, digits));

describe('blend, bar by bar', () => {
  const K = KILL_DB;
  const plan = blend(8, 4);
  const expected: [side: 'outgoing' | 'incoming', lane: Lane, values: number[]][] = [
    ['outgoing', 'fader', [1, 0.98, 0.92, 0.83, 0.71, 0.56, 0.38, 0.2, 0]],
    ['outgoing', 'low', [0, 0, 0, 0, K, K, K, K, K]],
    ['outgoing', 'mid', [0, 0, 0, 0, 0, -3, -6, -9, -12]],
    ['outgoing', 'high', [0, 0, 0, 0, 0, -3, -6, -9, -12]],
    ['incoming', 'fader', [0, 0.2, 0.38, 0.56, 0.71, 0.83, 0.92, 0.98, 1]],
    ['incoming', 'low', [K, K, K, K, 0, 0, 0, 0, 0]],
    ['incoming', 'mid', [-12, -9, -6, -3, 0, 0, 0, 0, 0]],
    ['incoming', 'high', [-12, -6, 0, 0, 0, 0, 0, 0, 0]],
  ];

  it.each(expected)('%s %s', (side, lane, values) => {
    expect(row(plan, side, lane)).toEqual(roughly(values, 1.7));
    expect(row(blend(16, 4), side, lane)).toEqual(roughly(values, 1.7));
  });

  it.each(lengths)('swaps the bass in the last quarter beat before the middle of %i bars', (n) => {
    const middle = n * 2;
    const mix = blend(n, 4);
    expect(laneAt(mix, 'outgoing', 'low', middle - 0.25)).toBe(0);
    expect(laneAt(mix, 'incoming', 'low', middle - 0.25)).toBe(KILL_DB);
    expect(laneAt(mix, 'outgoing', 'low', middle)).toBe(KILL_DB);
    expect(laneAt(mix, 'incoming', 'low', middle)).toBe(0);
  });

  it('keeps equal power all the way', () => {
    for (let beat = 0; beat <= 32; beat += 0.5) {
      const [out, into] = [
        laneAt(plan, 'outgoing', 'fader', beat),
        laneAt(plan, 'incoming', 'fader', beat),
      ];
      expect(out ** 2 + into ** 2).toBeCloseTo(1, 12);
    }
  });
});

describe('sweep, bar by bar', () => {
  const plan = sweep(8, 4);

  it('thins out the live track', () => {
    expect(row(plan, 'outgoing', 'hpf').map(Math.round)).toEqual([
      HPF_OFF_HZ,
      30,
      45,
      67,
      100,
      150,
      224,
      334,
      500,
    ]);
    expect(row(plan, 'outgoing', 'fader')).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 0]);
    expect(row(plan, 'outgoing', 'flDepth')).toEqual(
      roughly([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8]),
    );
    expect(row(plan, 'outgoing', 'flFb')).toEqual(
      roughly([0, 0, 0, 0, 0, 0.175, 0.35, 0.525, 0.7]),
    );
  });

  it('teases the highs of the next one', () => {
    expect(row(plan, 'incoming', 'fader')).toEqual(roughly([0, 0, 0, 0, 0, 0.17, 0.33, 0.5, 1]));
    expect(row(plan, 'incoming', 'low').slice(0, 8)).toEqual(Array(8).fill(KILL_DB));
    expect(row(plan, 'incoming', 'mid').slice(0, 8)).toEqual(Array(8).fill(KILL_DB));
  });
});

describe('glitch', () => {
  const at = (plan: Plan, lane: Lane, beats: number[]) =>
    beats.map((beat) => laneAt(plan, 'outgoing', lane, beat));

  it('tightens the roll over the last two of 8 bars', () => {
    const plan = glitch(8, 4, 'straight');
    expect(at(plan, 'roll', [23.9, 24, 28, 30, 31, 32])).toEqual([0, 1, 1 / 2, 1 / 4, 1 / 8, 0]);
    expect(at(plan, 'hpf', [24, 28, 30, 31, 32]).map(Math.round)).toEqual([20, 71, 133, 182, 250]);
    expect(laneAt(plan, 'incoming', 'fader', 20)).toBeCloseTo(0.42, 2);
    expect(laneAt(plan, 'incoming', 'fader', 24)).toBe(0);
  });

  it('rolls over the last 4 of 16 bars', () => {
    expect(at(glitch(16, 4, 'straight'), 'roll', [47.9, 48, 56, 60, 62])).toEqual([
      0,
      1,
      1 / 2,
      1 / 4,
      1 / 8,
    ]);
  });

  it('keeps a triplet feel in thirds', () => {
    expect(at(glitch(8, 4, 'triplet'), 'roll', [24, 28, 30, 31])).toEqual([1, 1 / 3, 1 / 6, 1 / 6]);
  });
});

it('starts every lane where it rests, because a touch may end on the same beat', () => {
  for (const plan of all.filter(({ style }) => style !== 'dropCut'))
    for (const lane of lanes) expect(laneAt(plan, 'outgoing', lane, 0)).toBe(NEUTRAL[lane]);
});

it('lets nothing of the old song be heard after a drop, not even its echo', () => {
  for (const lane of ['fader', 'echoOut', 'echoFb'] as const)
    expect(laneAt(dropCut, 'outgoing', lane, 0)).toBe(0);
});

describe('relay', () => {
  const plan = relay(16, 4);
  const bands = ['high', 'mid', 'low'] as const;
  const isOpen = (side: 'outgoing' | 'incoming', band: Lane, beat: number) =>
    laneAt(plan, side, band, beat) === 0;

  it('hands over the treble, then the middle, and the bass on T1', () => {
    expect(bands.map((band) => isOpen('outgoing', band, 0))).toEqual([true, true, true]);
    expect(bands.map((band) => isOpen('incoming', band, 16))).toEqual([true, false, false]);
    expect(bands.map((band) => isOpen('incoming', band, 32))).toEqual([true, true, false]);
    expect(bands.map((band) => isOpen('incoming', band, 64))).toEqual([true, true, true]);
    expect(bands.map((band) => isOpen('outgoing', band, 16))).toEqual([false, true, true]);
    expect(bands.map((band) => isOpen('outgoing', band, 32))).toEqual([false, false, true]);
  });

  it('sends the last beat of each band into the echo, and leaves two for that of the bass', () => {
    const gone = { highEcho: 16, midEcho: 32, lowEcho: 62 } as const;
    for (const [lane, beat] of Object.entries(gone) as [Lane, number][]) {
      expect(laneAt(plan, 'outgoing', lane, beat - 1.1)).toBe(0);
      expect(laneAt(plan, 'outgoing', lane, beat - 0.5)).toBeGreaterThan(0.5);
      expect(laneAt(plan, 'outgoing', lane, beat)).toBe(0);
    }
    expect(isOpen('outgoing', 'low', 62)).toBe(false);
    expect(isOpen('incoming', 'low', 63.9)).toBe(false);
  });

  it('never has two songs at full level in one band for more than a beat', () => {
    for (const band of ['mid', 'low'] as const)
      for (let beat = 1; beat < 64; beat += 0.25)
        expect(isOpen('outgoing', band, beat) && isOpen('incoming', band, beat)).toBe(false);
  });
});

describe.each([
  ['echo', echo(8, 4), 30],
  ['echoCut', echoCut(4), 2],
] as const)('%s', (_, plan, gone) => {
  it('fills the echo, then leaves nothing but its repeats', () => {
    for (const band of ['midEcho', 'highEcho'] as const) {
      expect(laneAt(plan, 'outgoing', band, gone - 0.01)).toBeGreaterThan(0.8);
      expect(laneAt(plan, 'outgoing', band, gone)).toBe(0);
    }
    for (const band of ['low', 'mid', 'high'] as const)
      expect(laneAt(plan, 'outgoing', band, gone)).toBe(KILL_DB);
    expect(laneAt(plan, 'outgoing', 'echoFb', plan.beats)).toBeGreaterThan(0.4);
  });
});

it('fades plainly in seconds when no beat can be trusted', () => {
  expect(laneAt(safeFade, 'outgoing', 'low', 0.25)).toBe(KILL_DB);
  expect(laneAt(safeFade, 'incoming', 'fader', 1)).toBe(0);
  expect(laneAt(safeFade, 'incoming', 'low', 1.75)).toBe(KILL_DB);
  expect(laneAt(safeFade, 'incoming', 'low', 2)).toBe(0);
});

describe.each(all.map((plan) => [`${plan.style} over ${plan.beats} beats`, plan] as const))(
  '%s',
  (_, plan) => {
    it('starts from a neutral live track and leaves a neutral next one', () => {
      if (plan.beats)
        for (const lane of lanes) expect(laneAt(plan, 'outgoing', lane, 0)).toBe(NEUTRAL[lane]);
      for (const lane of lanes)
        expect(laneAt(plan, 'incoming', lane, plan.beats)).toBeCloseTo(NEUTRAL[lane], 12);
      expect(laneAt(plan, 'outgoing', 'fader', plan.beats)).toBeCloseTo(0, 12);
    });

    it('ends the echo by itself', () => {
      for (const band of ['lowEcho', 'midEcho', 'highEcho'] as const)
        expect(laneAt(plan, 'outgoing', band, plan.beats)).toBe(0);
      // At 0.7 a repeat takes about 20 beats to become inaudible, and the next song has its own.
      for (let beat = 0; beat <= plan.beats; beat += 0.5)
        expect(laneAt(plan, 'outgoing', 'echoFb', beat)).toBeLessThanOrEqual(0.7);
    });

    it('has its points in order', () => {
      for (const points of [...Object.values(plan.outgoing), ...Object.values(plan.incoming)])
        expect(points.map(([beat]) => beat)).toEqual(
          points.map(([beat]) => beat).toSorted((a, b) => a - b),
        );
    });

    it('never lets two basslines play together', () => {
      const step = 1 / 64;
      let together = 0;
      for (let beat = 0; beat < plan.beats; beat += step) {
        const bass = (['outgoing', 'incoming'] as const).map((side) => {
          const open = laneAt(plan, side, 'hpf', beat) <= 150;
          return open
            ? laneAt(plan, side, 'fader', beat) * 10 ** (laneAt(plan, side, 'low', beat) / 20)
            : 0;
        });
        if (Math.min(...bass) > 0.25) together += step;
      }
      expect(together).toBeLessThanOrEqual(0.25);
    });
  },
);

it('never lets two tracks sound together in a cut', () => {
  for (const plan of [dropCut, brakeCut(3), brakeCut(4), echoCut(3), echoCut(4)])
    for (let beat = 0; beat <= plan.beats; beat += 1 / 64) {
      const faders = (['outgoing', 'incoming'] as const).map((side) =>
        laneAt(plan, side, 'fader', beat),
      );
      expect(Math.min(...faders)).toBe(0);
    }
});
