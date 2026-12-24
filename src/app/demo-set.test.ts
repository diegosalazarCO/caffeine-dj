import { beforeAll, describe, expect, it } from 'vitest';
import manifest from '../../public/demo-manifest.json';
import { bandPlaysAlone, FakeMixer } from '../core/fake-mixer.ts';
import { beatAtSource } from '../core/grid.ts';
import { CHOSEN_SET, MOODS, sortByMood, type Mood } from '../core/mood.ts';
import type { Mix } from '../core/plan.ts';
import type { Track } from '../core/ports.ts';
import type { TrackAnalysis } from '../core/track.ts';
import type { Preset } from '../core/transition.ts';
import { DEMO_MOODS, DEMO_OPTIONS } from './demo.ts';
import { Session } from './session.ts';

const songs = manifest.tracks as readonly (Track & { readonly analysis: TrackAnalysis })[];
const tracks = songs.map((song): Track => ({ ...song, profile: song.analysis }));
const analysisOf = (id: string) => songs.find((song) => song.id === id)!.analysis;

/** The bars for which a song is in the set. They have to be heard with nothing else on top. */
const HOOK: Record<string, readonly [fromBar: number, toBar: number]> = {
  discipline: [20, 28],
  'night-owl': [8, 28],
  '34-ghosts': [16, 28],
  'clay-heart': [32, 40],
  politicold: [16, 48],
  used: [16, 48],
  fearful: [8, 16],
  '13-ghosts': [16, 40],
  'bust-this': [24, 40],
  'bad-sign': [28, 36],
  consequences: [24, 40],
  'her-song': [16, 28],
};

interface WishAt {
  /** 0 for before Start Set. */
  readonly atS: number;
  readonly moods: readonly Mood[];
}

interface Played {
  /** Every mix, and the ids of the two songs in it. */
  readonly mixes: (Mix & { readonly from: string; readonly to: string })[];
  /** For each song in turn, the bars that were heard alone. */
  readonly alone: { readonly id: string; readonly fromBar: number; toBar: number }[];
}

/** Plays the demo as a visitor hears it. The mixer refuses every order that comes too late. */
async function play(
  count: number,
  { preset = 'blend' as Preset, tapsS = [] as number[], wishes = [] as WishAt[] } = {},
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
  const waiting = [...wishes];
  if (waiting[0]?.atS === 0) session.setWish({ moods: waiting.shift()!.moods });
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
    if (mixer.timeS >= (waiting[0]?.atS ?? Infinity))
      session.setWish({ moods: waiting.shift()!.moods });
    session.tick();
    await settle();
    const { live, next } = session.view();
    for (const command of mixer.commands.splice(0))
      if (command.type === 'mix')
        played.mixes.push({ ...command.mix, from: live!.track.id, to: next!.track.id });

    const heard = mixer.heard();
    // The first song starts a moment after the tap, and nothing may be silent after that but where our band plays alone.
    if (mixer.timeS > 0.5 && !bandPlaysAlone(played.mixes.at(-1), mixer.timeS))
      expect(heard.length, `at ${mixer.timeS} s`).toBeGreaterThan(0);
    // Under a song that comes in, our own band is no song.
    if (!live || heard.length !== 1) continue;
    if (session.hear().live!.id !== `${heard[0]!.deck} ${live.track.id}`) continue;
    const bar = beatAtSource(analysisOf(live.track.id).grid, heard[0]!.sourceS) / 4;
    const last = played.alone.at(-1);
    if (last?.id === live.track.id) last.toBar = bar;
    else played.alone.push({ id: live.track.id, fromBar: bar, toBar: bar });
  }
  return played;
}

describe('the demo set', () => {
  const { length } = tracks;
  let played: Played;
  beforeAll(async () => {
    played = await play(length + 2);
  });

  it('mixes by itself within a minute, and stands on the second song soon after', () => {
    const [first] = played.mixes;
    expect(first).toMatchObject({ from: 'discipline', to: 'night-owl' });
    expect(first!.startS).toBeLessThan(60);
    expect(first!.endS).toBeLessThan(75);
  });

  it('plays every song in its order, and then starts over', () => {
    const ids = tracks.map(({ id }) => id);
    expect(played.mixes.map(({ from }) => from)).toEqual([...ids, ...ids.slice(0, 2)]);
  });

  it.each(['blend', 'auto'] as const)(
    'lets the best part of every song be heard alone in %s',
    async (preset) => {
      const { alone } = preset === 'blend' ? played : await play(length + 2, { preset });
      // The last one has only just begun.
      for (const { id, fromBar, toBar } of alone.slice(0, length)) {
        const [from, to] = HOOK[id]!;
        expect(fromBar, `${id} comes in`).toBeLessThan(from + 0.2);
        expect(toBar, `${id} leaves`).toBeGreaterThan(to - 0.2);
      }
    },
  );

  it.each(['blend', 'relay', 'echo', 'sweep', 'glitch'] as const)(
    'cuts only around the two fast metal songs in %s, and beat-matches the rest',
    async (preset) => {
      const { mixes } = await play(length, { preset });
      const cuts = mixes.filter(({ plan }) => !plan.beatMatched);
      expect(cuts.map(({ from, to }) => `${from} > ${to}`)).toEqual([
        'clay-heart > politicold',
        'used > fearful',
      ]);
      const styles = cuts.map(({ plan }) => plan.style);
      expect(new Set(styles)).toEqual(new Set([preset === 'echo' ? 'echoCut' : 'brakeCut']));
    },
  );
});

it.each(['blend', 'relay', 'echo', 'sweep', 'glitch'] as const)(
  'answers an early Mix Next with a real mix in %s',
  async (preset) => {
    const { mixes } = await play(1, { preset, tapsS: [5] });
    expect(mixes[0]).toMatchObject({ plan: { style: preset, beatMatched: true } });
    // The next line of four bars.
    expect(mixes[0]!.startS).toBeLessThan(5 + 0.5 + 4 * 2);
  },
);

it('shows a visitor six different handovers in six minutes, and our band where the beat would stop', async () => {
  const { mixes } = await play(tracks.length, { preset: 'auto' });
  const styles = mixes.map(({ plan }) => plan.style);
  expect(styles.slice(0, 6)).toEqual(['relay', 'echo', 'sweep', 'bridge', 'glitch', 'brakeCut']);
  // Nothing overlaps with the two fast metal songs. The other two bridges lead from one genre to another.
  const apart = mixes.filter(({ plan }) => !plan.beatMatched);
  expect(apart.map(({ from, to, plan }) => `${from} > ${to}: ${plan.style}`)).toEqual([
    'clay-heart > politicold: bridge',
    'used > fearful: brakeCut',
    'fearful > 13-ghosts: bridge',
    'bad-sign > consequences: bridge',
  ]);
  expect(mixes[5]!.endS).toBeLessThan(370);
  expect(new Set(styles).size).toBe(7);
});

it('survives a visitor who cannot stop tapping Mix Next', async () => {
  const tapsS = Array.from({ length: 300 }, (_, tap) => 2 + tap);
  const { mixes } = await play(tracks.length, { tapsS });
  const ids = tracks.map(({ id }) => id);
  expect(mixes.map(({ from }) => from).slice(0, ids.length)).toEqual(ids);
});

describe('the moods of the demo', () => {
  const tiles = sortByMood(tracks, CHOSEN_SET);
  const idsOf = (mood: Mood) => tiles.get(mood)!.map(({ id }) => id);
  const filled = MOODS.filter((mood) => idsOf(mood).length);

  it('has a second song for every mood that can be tapped, or one would follow itself', () => {
    for (const mood of filled) expect(idsOf(mood).length, mood).toBeGreaterThanOrEqual(2);
    expect(filled).toEqual(DEMO_MOODS);
  });

  it.each(filled)('begins with %s and stays there', async (mood) => {
    const { mixes } = await play(6, { wishes: [{ atS: 0, moods: [mood] }] });
    const heard = [mixes[0]!.from, ...mixes.map(({ to }) => to)];
    for (const id of heard) expect(idsOf(mood)).toContain(id);
    // All of them, before one comes again.
    const round = heard.slice(0, idsOf(mood).length);
    expect(new Set(round).size).toBe(round.length);
  });

  it.each(filled)('turns to %s within half a minute of a tap', async (mood) => {
    // Night Owl has just been mixed in by then, and fits few of them.
    const { mixes, alone } = await play(4, { wishes: [{ atS: 80, moods: [mood] }] });
    const isLive = (id: string) => idsOf(mood).includes(id);
    const turn = mixes.findIndex(({ endS }) => endS > 80);
    if (!isLive(mixes[turn]!.from)) expect(mixes[turn]!.startS).toBeLessThan(80 + 10);
    if (!isLive(mixes[turn]!.from)) expect(mixes[turn]!.endS).toBeLessThan(80 + 30);
    for (const { to } of mixes.slice(turn)) expect(isLive(to), to).toBe(true);
    expect(alone.length).toBeGreaterThan(turn + 1);
  });

  it('goes back to its order when the last mood is let go', async () => {
    const wishes = [
      { atS: 20, moods: ['melancholic'] as const },
      { atS: 60, moods: [] },
    ];
    const { mixes } = await play(4, { wishes });
    const rest = mixes.slice(1).map(({ to }) => to);
    const places = rest.map((id) => tracks.findIndex((track) => track.id === id));
    expect(places).toEqual(places.toSorted((a, b) => a - b));
  });
});
