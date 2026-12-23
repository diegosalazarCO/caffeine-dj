import { beforeAll, describe, expect, it } from 'vitest';
import manifest from '../../public/demo-manifest.json';
import { FakeMixer } from '../core/fake-mixer.ts';
import { beatAtSource } from '../core/grid.ts';
import type { Mix } from '../core/plan.ts';
import type { Track } from '../core/ports.ts';
import type { TrackAnalysis } from '../core/track.ts';
import type { Preset } from '../core/transition.ts';
import { DEMO_OPTIONS } from './demo.ts';
import { Session } from './session.ts';

const songs = manifest.tracks as readonly (Track & { readonly analysis: TrackAnalysis })[];
const tracks = songs.map((song): Track => ({ ...song, profile: song.analysis }));
const analysisOf = (id: string) => songs.find((song) => song.id === id)!.analysis;

/** Bars that hold the tune everybody knows. They have to be heard with nothing else on top. */
const FAMOUS: Record<string, readonly [fromBar: number, toBar: number]> = {
  'rising-sun': [2, 16],
  'ode-to-joy': [16, 32],
  'swan-lake': [8, 16],
  'mountain-king': [8, 32],
  'drunken-sailor': [36, 40],
};

interface Played {
  /** Every mix, and the ids of the two songs in it. */
  readonly mixes: (Mix & { readonly from: string; readonly to: string })[];
  /** For each song in turn, the bars that were heard alone. */
  readonly alone: { readonly id: string; readonly fromBar: number; toBar: number }[];
}

/** Plays the demo as a visitor hears it. The mixer refuses every order that comes too late. */
async function play(
  count: number,
  { preset = 'blend' as Preset, tapsS = [] as number[] } = {},
): Promise<Played> {
  const mixer = new FakeMixer();
  const crate = { id: 'demo', name: 'Songs', keepOrder: true, tracks };
  const source = {
    crates: async () => [crate],
    read: async (id: string) => ({ audio: new ArrayBuffer(4), analysis: analysisOf(id) }),
  };
  const analyser = { analyse: () => Promise.reject(new Error('the manifest has it all')) };
  const session = new Session({ mixer, source, analyser }, DEMO_OPTIONS);
  const settle = async () => {
    for (let turn = 0; turn < 30; turn++) await null;
  };
  await session.refresh();
  session.setPreset(preset);
  session.start();
  await settle();

  const played: Played = { mixes: [], alone: [] };
  const taps = [...tapsS];
  while (mixer.timeS < (played.mixes[count - 1]?.endS ?? Infinity) + 1) {
    mixer.timeS += 0.1;
    if (mixer.timeS >= (taps[0] ?? Infinity)) {
      taps.shift();
      session.mixNext();
    }
    session.tick();
    await settle();
    const { live, next } = session.view();
    for (const command of mixer.commands.splice(0))
      if (command.type === 'mix')
        played.mixes.push({ ...command.mix, from: live!.track.id, to: next!.track.id });

    const heard = mixer.heard();
    // The first song starts a moment after the tap, and nothing may be silent after that.
    if (mixer.timeS > 0.5) expect(heard.length, `at ${mixer.timeS} s`).toBeGreaterThan(0);
    if (heard.length !== 1 || !live) continue;
    const bar = beatAtSource(analysisOf(live.track.id).grid, heard[0]!.sourceS) / 4;
    const last = played.alone.at(-1);
    if (last?.id === live.track.id) last.toBar = bar;
    else played.alone.push({ id: live.track.id, fromBar: bar, toBar: bar });
  }
  return played;
}

describe('the demo set', () => {
  let played: Played;
  beforeAll(async () => {
    played = await play(10);
  });

  it('mixes by itself within a minute, and stands on the second song soon after', () => {
    const [first] = played.mixes;
    expect(first).toMatchObject({ from: 'rising-sun', to: 'ode-to-joy' });
    expect(first!.startS).toBeLessThan(45);
    expect(first!.endS).toBeLessThan(70);
  });

  it('lets the famous part of every song be heard alone', () => {
    // The last one has only just begun.
    for (const { id, fromBar, toBar } of played.alone.slice(0, 10)) {
      const [from, to] = FAMOUS[id]!;
      expect(fromBar, `${id} comes in`).toBeLessThan(from + 0.1);
      expect(toBar, `${id} leaves`).toBeGreaterThan(to - 0.1);
    }
  });

  it('beat-matches four mixes in every round, and starts over with a cut', () => {
    const styles = played.mixes.map(({ plan }) => plan.style);
    const round = ['blend', 'blend', 'blend', 'blend', 'brakeCut'];
    expect(styles).toEqual([...round, ...round]);
    expect(played.mixes[5]).toMatchObject({ from: 'rising-sun', to: 'ode-to-joy' });
  });

  it('takes the long blend where two songs share a key', () => {
    const bars = played.mixes.slice(0, 4).map(({ plan }) => plan.beats / 4);
    expect(bars).toEqual([16, 8, 8, 16]);
  });
});

it.each(['sweep', 'glitch'] as const)('keeps four beat-matched mixes in %s', async (preset) => {
  const { mixes } = await play(5, { preset });
  expect(mixes.map(({ plan }) => plan.style)).toEqual([...Array(4).fill(preset), 'brakeCut']);
});

it.each(['blend', 'sweep', 'glitch'] as const)(
  'answers an early Mix Next with a real mix in %s',
  async (preset) => {
    const { mixes } = await play(1, { preset, tapsS: [5] });
    expect(mixes[0]).toMatchObject({ plan: { style: preset, beatMatched: true } });
    // The next line of four bars.
    expect(mixes[0]!.startS).toBeLessThan(5 + 0.5 + 4 * 1.6);
  },
);

it('survives a visitor who cannot stop tapping Mix Next', async () => {
  const tapsS = Array.from({ length: 200 }, (_, tap) => 2 + tap);
  const { mixes } = await play(10, { tapsS });
  expect(mixes.map(({ from }) => from).slice(0, 5)).toEqual(tracks.map(({ id }) => id));
});
