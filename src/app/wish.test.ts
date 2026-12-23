// The studio: a library that grows, and a listener who picks moods.
import { describe, expect, it, vi } from 'vitest';
import { FakeMixer } from '../core/fake-mixer.ts';
import { steadyTrack } from '../core/fake-tracks.ts';
import { MOODS, type Mood } from '../core/mood.ts';
import type { Crate, Track } from '../core/ports.ts';
import { profileOf, type TrackAnalysis } from '../core/track.ts';
import { Session, type SessionOptions } from './session.ts';

// How songs sound in a mood is not the question here, so their titles say it.
vi.mock('../core/mood.ts', async (original) => {
  const moods = await original<typeof import('../core/mood.ts')>();
  const sortByMood = (songs: readonly Track[]) =>
    new Map(
      moods.MOODS.map((mood) => [
        mood,
        songs.filter(({ title, profile }) => profile && title.includes(mood)),
      ]),
    );
  return { ...moods, sortByMood };
});
const [ONE, TWO, THREE] = MOODS;
const inMood = (...moods: Mood[]) => ({ title: `A song that is ${moods.join(' and ')}` });

const analyses = new Map<string, TrackAnalysis>();
const at = (bpm: number, more: Partial<Track> = {}): Track => {
  const id = more.id ?? `${bpm}`;
  const analysis = steadyTrack(bpm, { bars: 40 });
  analyses.set(id, analysis);
  return { id, title: `Song ${id}`, profile: profileOf(analysis), ...more };
};
const unknown = ({ profile: _, ...track }: Track): Track => track;
const crate = (id: string, ...tracks: Track[]): Crate => ({
  id,
  name: id,
  keepOrder: false,
  tracks,
});

const settle = async () => {
  for (let turn = 0; turn < 40; turn++) await null;
};

async function studio(crates: Crate[], options?: SessionOptions) {
  const mixer = new FakeMixer();
  const read = vi.fn(async (id: string) => ({
    audio: new ArrayBuffer(4),
    analysis: analyses.get(id)!,
  }));
  const list = vi.fn(async (): Promise<Crate[]> => []);
  const analyser = { analyse: () => Promise.reject(new Error('the Mac has it all')) };
  const session = new Session({ mixer, source: { crates: list, read }, analyser }, options);
  /** Every answer of the Mac is a new copy. */
  const refresh = async (...now: Crate[]) => {
    list.mockResolvedValue(JSON.parse(JSON.stringify(now)));
    await session.refresh();
    await settle();
  };
  await refresh(...crates);
  const wait = async (seconds: number) => {
    for (const untilS = mixer.timeS + seconds; mixer.timeS < untilS - 1e-6;) {
      mixer.timeS += 0.25;
      session.tick();
      await settle();
    }
  };
  const start = async () => {
    session.start();
    await settle();
  };
  const reads = () => read.mock.calls.map(([id]) => id);
  const listed = () => session.view().tracks.map(({ id }) => id);
  return { session, mixer, list, read, reads, listed, refresh, wait, start };
}

describe('the wish', () => {
  const songs = [
    at(100, inMood(ONE)),
    at(102, inMood(TWO)),
    at(104, inMood(ONE, TWO)),
    unknown(at(106)),
  ];

  it('is for every song until the listener picks a mood', async () => {
    const { session, listed } = await studio([crate('x', ...songs)]);
    expect(session.view()).toMatchObject({ wish: { moods: [], leftOut: [] }, songs: 4 });
    expect(listed()).toHaveLength(4);
  });

  it('adds up several moods, and counts the songs of each', async () => {
    const { session, listed } = await studio([crate('x', ...songs)]);
    const { moods } = session.view();
    expect([...moods.keys()]).toEqual([...MOODS]);
    expect([ONE, TWO, THREE].map((mood) => moods.get(mood))).toEqual([2, 2, 0]);
    session.setWish({ moods: [ONE] });
    expect(session.view().songs).toBe(2);
    expect(listed().toSorted()).toEqual(['100', '104']);
    session.setWish({ moods: [ONE, TWO] });
    expect(session.view().songs).toBe(3);
  });

  it('leaves out crates, but not a song that another one has as well', async () => {
    const [twin, other] = [
      at(100, { id: 'twin', songId: 'same' }),
      at(100, { id: 'other', songId: 'same' }),
    ];
    const { session, listed } = await studio([crate('x', twin, at(102)), crate('y', other)]);
    expect(listed()).toEqual(['twin', '102']);
    session.setWish({ leftOut: ['x'] });
    expect(listed()).toEqual(['other']);
    expect(session.view()).toMatchObject({ songs: 1, wish: { moods: [], leftOut: ['x'] } });
    session.setWish({ leftOut: ['x', 'y'] });
    expect(session.view()).toMatchObject({
      songs: 0,
      canStart: false,
      message: 'Every playlist is left out',
    });
  });

  it('chooses the next song anew in the middle of a set, and lets the live one go on', async () => {
    const { session, mixer, start } = await studio([crate('x', ...songs)]);
    await start();
    expect(session.view()).toMatchObject({ live: { track: { id: '100' } } });
    session.setWish({ moods: [TWO] });
    await settle();
    expect(session.view()).toMatchObject({
      live: { track: { id: '100' } },
      next: { track: { id: '102' }, ready: true },
    });
    expect(mixer.peakLoaded).toBe(2);
  });
});

describe('the search', () => {
  it('finds songs in any crate, and a found one can be played whatever the wish', async () => {
    const song = at(90, { id: 'found', title: 'Déjà Vu', artist: 'Beyoncé' });
    const { session, start } = await studio([crate('x', at(100), at(102)), crate('y', song)], {
      wish: { moods: [], leftOut: ['y'] },
    });
    await start();
    const [found, ...others] = session.search('beyonce deja');
    expect(others).toEqual([]);
    session.queueNext(found!);
    await settle();
    expect(session.view().next?.track.id).toBe('found');
  });
});
