import { describe, expect, it, vi } from 'vitest';
import { FakeMixer } from '../core/fake-mixer.ts';
import { seededRandom, steadyTrack } from '../core/fake-tracks.ts';
import {
  SoundNotStarted,
  SourceUnreachable,
  type Crate,
  type Track,
  type TrackFile,
} from '../core/ports.ts';
import type { TrackAnalysis } from '../core/track.ts';
import { Session, type SessionOptions } from './session.ts';
import { WRONG_BROWSER } from './view.ts';

/** What the source knows about each song, by id. */
const known = new Map<string, TrackAnalysis | undefined>();
const song = (id: string, analysis?: TrackAnalysis): Track => {
  known.set(id, analysis);
  return { id, title: `Song ${id}`, ...(analysis && { profile: analysis }) };
};
const at120 = steadyTrack(120, { bars: 40 });
const crateOf = (tracks: Track[]): Crate => ({ id: 'c', name: 'Crate', keepOrder: true, tracks });

/** Lets promises that wait for nothing but each other finish. */
const settle = async () => {
  for (let turn = 0; turn < 30; turn++) await null;
};

async function studio(tracks: Track[], options?: SessionOptions) {
  const mixer = new FakeMixer();
  const [resume, pause] = [vi.spyOn(mixer, 'resume'), vi.spyOn(mixer, 'pause')];
  const files = new Map<string, ArrayBuffer>();
  const read = vi.fn(async (id: string) => {
    if (!files.has(id)) files.set(id, new ArrayBuffer(4));
    return files.get(id)!;
  });
  const analyse = vi.fn(async () => at120);
  const crates = vi.fn(async (): Promise<Crate[]> => [crateOf(tracks)]);
  const source = {
    crates,
    async read(id: string): Promise<TrackFile> {
      const [audio, analysis] = [await read(id), known.get(id)];
      return { audio, ...(analysis && { analysis }) };
    },
  };
  const session = new Session({ mixer, source, analyser: { analyse } }, options);
  await session.refresh();
  const wait = async (seconds: number) => {
    const untilS = mixer.timeS + seconds;
    while (mixer.timeS < untilS - 1e-6) {
      mixer.timeS += 0.25;
      session.tick();
      await settle();
    }
  };
  const start = async () => {
    session.start();
    await settle();
  };
  return { session, mixer, resume, pause, crates, read, analyse, files, wait, start };
}

/** Keeps some downloads waiting until they are delivered by hand. */
function holdBack(read: { mockImplementation: (read: Read) => unknown }, ids: string[]) {
  const waiting = new Map<string, () => void>();
  read.mockImplementation((id) =>
    ids.includes(id)
      ? new Promise((resolve) => waiting.set(id, () => resolve(new ArrayBuffer(4))))
      : Promise.resolve(new ArrayBuffer(4)),
  );
  return (id: string) => waiting.get(id)?.();
}

type Read = (id: string) => Promise<ArrayBuffer>;

const readIds = (read: { mock: { calls: string[][] } }) => read.mock.calls.map(([id]) => id);

describe('a set', () => {
  it('starts the first track, and loads the second at once', async () => {
    const { session, mixer, read, start } = await studio([song('a', at120), song('b', at120)]);
    await start();
    expect(mixer.commands[0]).toMatchObject({ type: 'play', start: { deck: 'A' } });
    expect(readIds(read)).toEqual(['a', 'b']);
    expect(session.view()).toMatchObject({
      phase: 'CRUISING',
      live: { track: { id: 'a' } },
      next: { track: { id: 'b' }, ready: true },
    });
  });

  it('goes on for 20 tracks with two in memory at the most, and never a silent moment', async () => {
    const random = seededRandom(9);
    const tracks = Array.from({ length: 20 }, (_, i) =>
      song(`${i}`, steadyTrack(90 + random() * 80, { bars: 40 + Math.floor(random() * 40) })),
    );
    const { session, mixer, read, wait, start } = await studio(tracks);
    await start();
    for (let minute = 0; read.mock.calls.length <= 21 && minute < 60; minute++)
      for (let second = 0; second < 60; second++) {
        await wait(1);
        const heard = mixer.heard().map(({ deck, sourceS }) => ({ deck, sourceS }));
        expect(heard.length, `at ${mixer.timeS} s`).toBeGreaterThan(0);
      }
    expect(readIds(read).slice(0, 21)).toEqual([...tracks.map(({ id }) => id), '0']);
    expect(mixer.peakLoaded).toBe(2);
    expect(session.view().phase).not.toBe('IDLE');
  });

  it('will not start without music, and says why', async () => {
    const { session, mixer } = await studio([]);
    expect(session.view()).toMatchObject({ canStart: false, message: 'This crate is empty' });
    session.start();
    expect(session.view().phase).toBe('IDLE');
    expect(mixer.commands).toEqual([]);
  });

  it('passes the solo limit of the demo on', async () => {
    const long = steadyTrack(120);
    const tracks = [song('a', long), song('b', long)];
    const { mixer, wait, start } = await studio(tracks, { maxSoloBars: 32 });
    await start();
    await wait(60);
    const mix = mixer.commands.find((command) => command.type === 'mix');
    expect(mix?.mix.startS).toBeCloseTo(64.2, 6);
  });
});

describe('a track without analysis', () => {
  it('is analysed once from the mono copy of the decoder', async () => {
    const { analyse, wait, start } = await studio([song('new')]);
    await start();
    expect(analyse).toHaveBeenCalledTimes(1);
    expect(analyse).toHaveBeenCalledWith({ samples: new Float32Array(1), sampleRate: 22050 });
    await wait(100);
    expect(analyse).toHaveBeenCalledTimes(1);
  });
});

describe('Queue Next', () => {
  it('replaces the loaded track, which keeps its place in the crate', async () => {
    const tracks = [song('a', at120), song('b', at120)];
    const { session, mixer, read, wait, start } = await studio(tracks);
    await start();
    session.queueNext(song('x', at120));
    await settle();
    expect(session.view().next).toMatchObject({ track: { id: 'x' }, ready: true });
    expect(mixer.peakLoaded).toBe(2);
    await wait(85);
    expect(readIds(read)).toEqual(['a', 'b', 'x', 'b']);
  });

  it('keeps two taps in order without loading anything twice', async () => {
    const { session, read, start } = await studio([song('a', at120), song('b', at120)]);
    await start();
    session.queueNext(song('x', at120));
    await settle();
    session.queueNext(song('y', at120));
    await settle();
    expect(session.view().next?.track.id).toBe('x');
    expect(readIds(read)).toEqual(['a', 'b', 'x']);
  });

  it.each([
    ['before', ['b', 'x']],
    ['after', ['x', 'b']],
  ])('forgets a replaced download that arrives %s the new one', async (_, arrivals) => {
    const { session, mixer, read, start } = await studio([song('a', at120), song('b', at120)]);
    const deliver = holdBack(read, ['b', 'x']);
    await start();
    session.queueNext(song('x', at120));
    await settle();
    for (const id of arrivals) {
      deliver(id);
      await settle();
    }
    expect(session.view().next).toMatchObject({ track: { id: 'x' }, ready: true });
    expect(mixer.loaded.size).toBe(2);
    expect(mixer.peakLoaded).toBe(2);
  });

  it('keeps a track that was coming anyway in front of later taps', async () => {
    const [b, x] = [song('b', at120), song('x', at120)];
    const { session, read, wait, start } = await studio([song('a', at120), b]);
    await start();
    session.queueNext(b);
    session.queueNext(x);
    await settle();
    expect(session.view().next?.track.id).toBe('b');
    await wait(85);
    expect(readIds(read)).toEqual(['a', 'b', 'x']);
  });

  it('remembers that tap when the library goes away', async () => {
    const [b, x] = [song('b', at120), song('x', at120)];
    const { session, read, wait, start } = await studio([song('a', at120), b]);
    let fail = () => {};
    read.mockImplementation((id) =>
      id === 'b'
        ? new Promise((_, reject) => (fail = () => reject(new SourceUnreachable('asleep'))))
        : Promise.resolve(new ArrayBuffer(4)),
    );
    await start();
    session.queueNext(b);
    fail();
    await settle();
    read.mockImplementation(async () => new ArrayBuffer(4));
    session.queueNext(x);
    await settle();
    expect(session.view().next?.track.id).toBe('b');
    await wait(85);
    expect(readIds(read).at(-1)).toBe('x');
  });

  it('waits its turn once a mix is on its way', async () => {
    const tracks = [song('a', at120), song('b', at120), song('c', at120)];
    const { session, read, wait, start } = await studio(tracks);
    await start();
    session.mixNext();
    expect(session.view().phase).toBe('PHASE_LOCKING');
    session.queueNext(song('x', at120));
    await wait(30);
    expect(session.view().live?.track.id).toBe('b');
    expect(readIds(read)).toEqual(['a', 'b', 'x']);
  });
});

describe('when something fails', () => {
  it('skips a file that will not play and says why', async () => {
    const tracks = [song('a', at120), song('bad', at120), song('c', at120)];
    const { session, mixer, files, start } = await studio(tracks);
    files.set('bad', new ArrayBuffer(8));
    mixer.brokenFiles.add(files.get('bad')!);
    await start();
    expect(session.view().next?.track.id).toBe('c');
    expect(session.view().problems.get('bad')).toBe('This file will not play');
    expect(mixer.loaded.size).toBe(2);
  });

  it('skips a sound too short to mix', async () => {
    const short = song('short', steadyTrack(120, { bars: 7 }));
    const { session, start } = await studio([song('a', at120), short]);
    await start();
    expect(session.view().problems.get('short')).toBe('Too short to mix');
    expect(session.view().next?.track.id).toBe('a');
  });

  it('stops trying when no file in the crate works', async () => {
    const { session, mixer, files, start } = await studio([song('bad', at120)]);
    files.set('bad', new ArrayBuffer(8));
    mixer.brokenFiles.add(files.get('bad')!);
    await start();
    expect(session.view()).toMatchObject({
      phase: 'IDLE',
      message: WRONG_BROWSER,
      canStart: false,
    });
    expect(mixer.loaded.size).toBe(0);
  });

  it.each([
    ['did not start', new SoundNotStarted(), 'IDLE', /^The sound did not start/],
    ['did not arrive', new SourceUnreachable(), 'ANALYZING', /^Lost the connection$/],
  ])('blames no song for a mixer that %s', async (_, reason, phase, message) => {
    const { session, mixer, read, wait, start } = await studio([
      song('a', at120),
      song('b', at120),
    ]);
    vi.spyOn(mixer, 'load').mockRejectedValueOnce(reason);
    await start();
    expect(session.view()).toMatchObject({ phase, message: expect.stringMatching(message) });
    expect(session.view().problems.size).toBe(0);
    // One waits for a tap, the other goes on by itself.
    if (phase === 'IDLE') await start();
    else await wait(5);
    expect(session.view()).toMatchObject({ phase: 'CRUISING', live: { track: { id: 'a' } } });
    expect(readIds(read)).toEqual(['a', 'a', 'b']);
  });

  it('keeps playing without the library, and tries the same track again every 5 seconds', async () => {
    const { session, read, wait, start } = await studio([song('a', at120), song('b', at120)]);
    let isAwake = false;
    read.mockImplementation(async (id) => {
      if (id === 'b' && !isAwake) throw new SourceUnreachable('asleep');
      return new ArrayBuffer(4);
    });
    await start();
    expect(session.view()).toMatchObject({ phase: 'CRUISING', message: 'Lost the connection' });
    await wait(12);
    expect(readIds(read)).toEqual(['a', 'b', 'b', 'b']);
    isAwake = true;
    await wait(5);
    expect(session.view()).toMatchObject({
      message: null,
      next: { track: { id: 'b' }, ready: true },
    });
  });

  it('can start again after the next track never arrived', async () => {
    const { session, mixer, read, wait, start } = await studio([
      song('a', at120),
      song('b', at120),
    ]);
    read.mockImplementation(async (id) => {
      if (id === 'b') throw new SourceUnreachable('asleep');
      return new ArrayBuffer(4);
    });
    await start();
    await wait(300);
    expect(session.view()).toMatchObject({ phase: 'IDLE', canStart: true });
    expect(mixer.loaded.size).toBe(0);
    read.mockImplementation(async () => new ArrayBuffer(4));
    await start();
    expect(session.view()).toMatchObject({ phase: 'CRUISING', live: { track: { id: 'b' } } });
    expect(mixer.peakLoaded).toBe(2);
  });
});

describe('the crates', () => {
  const [a, b, c] = [song('a', at120), song('b', at120), song('c', at120)];

  it('replace the loaded track when another one is opened', async () => {
    const { session, mixer, crates, start } = await studio([a, b]);
    const other = { ...crateOf([a, c]), id: 'other' };
    crates.mockResolvedValue([crateOf([a, b]), other]);
    await session.refresh();
    await start();
    session.openCrate('other');
    await settle();
    // Track a is playing, so it does not come again at once.
    expect(session.view()).toMatchObject({ crateId: 'other', next: { track: { id: 'c' } } });
    expect(mixer.peakLoaded).toBe(2);
  });

  it('replace the loaded track when a new order puts another one first', async () => {
    const [slow, fast, close] = [100, 150, 104].map((bpm) =>
      song(`${bpm}`, steadyTrack(bpm, { bars: 40 })),
    );
    const { session, mixer, start } = await studio([slow!, fast!, close!]);
    await start();
    expect(session.view().next?.track.id).toBe('150');
    session.setMixOrder(true);
    await settle();
    expect(session.view()).toMatchObject({ inMixOrder: true, next: { track: { id: '104' } } });
    expect(mixer.peakLoaded).toBe(2);
  });

  it('load nothing again for an order or a crate that is chosen already', async () => {
    const { session, read, start } = await studio([a, b]);
    await start();
    session.setMixOrder(false);
    session.openCrate('c');
    await settle();
    expect(session.choices.mixOrder).toBe(false);
    expect(readIds(read)).toEqual(['a', 'b']);
  });

  it('do not bring a track twice when one is opened during a mix', async () => {
    const { session, crates, read, wait, start } = await studio([a, b, c]);
    crates.mockResolvedValue([crateOf([a, b, c]), { ...crateOf([a, b, c]), id: 'copy' }]);
    await session.refresh();
    await start();
    session.mixNext();
    session.openCrate('copy');
    await wait(30);
    expect(readIds(read)).toEqual(['a', 'b', 'c']);
  });

  it('take over what is new without touching the next track', async () => {
    const { session, crates, read, wait, start } = await studio([a, b]);
    await start();
    crates.mockResolvedValue([crateOf([a, b, c])]);
    await session.refresh();
    expect(session.view().tracks).toHaveLength(3);
    await wait(85);
    expect(readIds(read)).toEqual(['a', 'b', 'c']);
  });

  describe('of a studio', () => {
    const at = (bpm: number) => song(`${bpm}`, steadyTrack(bpm, { bars: 40 }));
    const free = (id: string, tracks: Track[]) => ({ id, name: id, keepOrder: false, tracks });

    async function library(...listed: Crate[]) {
      const set = await studio([]);
      const list = async (...crates: Crate[]) => {
        // Every answer of the Mac is a new copy.
        set.crates.mockResolvedValue(JSON.parse(JSON.stringify(crates)));
        await set.session.refresh();
      };
      await list(...listed);
      return { ...set, list };
    }

    it('leave the next song and the list alone while new songs and profiles arrive', async () => {
      const unknown = { id: '102', title: 'Song 102' };
      const { session, mixer, read, wait, start, list } = await library(
        free('x', [at(100), at(150), at(104), unknown]),
      );
      await start();
      expect(session.view().next?.track.id).toBe('104');
      await list(free('x', [at(101), at(100), at(150), at(104), at(102)]));
      expect(session.view().tracks.map(({ id }) => id)).toEqual([
        '100',
        '104',
        '150',
        '102',
        '101',
      ]);
      expect(session.view().next).toMatchObject({ track: { id: '104' }, ready: true });
      expect(readIds(read)).toEqual(['100', '104']);
      await wait(100);
      // The song after that is one of the new ones, because it fits best.
      expect(readIds(read)).toEqual(['100', '104', '102']);
      expect(mixer.peakLoaded).toBe(2);
    });

    it('tell nobody when nothing is new', async () => {
      const crates = [free('x', [at(100), { ...at(104), coverUrl: 'cover' }]), free('y', [])];
      const { session, list } = await library(...crates);
      const listener = vi.fn();
      session.subscribe(listener);
      await list(...crates);
      expect(listener).toHaveBeenCalledTimes(1);
      await list(crates[0]!, free('y', [at(90)]));
      expect(listener).toHaveBeenCalledTimes(2);
    });

    it('go on with the songs from before until something is in the empty one that was opened', async () => {
      const x = free('x', [at(100), at(102), at(104)]);
      const { session, read, wait, start, list } = await library(x, free('new', []));
      await start();
      session.openCrate('new');
      await list(x, free('new', []), free('z', [at(98)]));
      expect(session.view()).toMatchObject({ crateId: 'new', tracks: [] });
      await wait(100);
      expect(session.view().live?.track.id).toBe('102');
      await list(x, free('new', [at(110)]));
      await settle();
      expect(session.view()).toMatchObject({
        crateId: 'new',
        tracks: [{ id: '110' }],
        live: { track: { id: '102' } },
        next: { track: { id: '110' } },
      });
      expect(readIds(read)).toEqual(['100', '102', '104', '110']);
    });

    it('make way for the next one with songs when the open one is deleted', async () => {
      const { session, mixer, start, list } = await library(
        free('x', [at(100), at(104)]),
        free('y', [at(102), at(98)]),
      );
      await start();
      await list(free('empty', []), free('y', [at(102), at(98)]));
      await settle();
      expect(session.view()).toMatchObject({
        crateId: 'y',
        live: { track: { id: '100' } },
        next: { track: { id: '102' } },
      });
      expect(mixer.peakLoaded).toBe(2);
    });

    it('can all disappear and come back in the middle of a set', async () => {
      const x = free('x', [at(100), at(102), at(104)]);
      const { session, read, wait, start, list } = await library(x);
      await start();
      await list();
      expect(session.view()).toMatchObject({ crateId: null, tracks: [], next: { ready: true } });
      await wait(100);
      expect(session.view().live?.track.id).toBe('102');
      await list(x);
      await settle();
      expect(session.view().next?.track.id).toBe('104');
      expect(readIds(read)).toEqual(['100', '102', '104']);
    });

    it('are listed one at a time, and once more for whoever asked in the meantime', async () => {
      const { session, crates } = await library();
      crates.mockClear();
      const answers: ((crates: Crate[]) => void)[] = [];
      crates.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
      const refreshes = [session.refresh()];
      await settle();
      refreshes.push(session.refresh(), session.refresh());
      await settle();
      expect(crates).toHaveBeenCalledTimes(1);
      answers[0]!([free('x', [at(100)])]);
      await settle();
      expect(crates).toHaveBeenCalledTimes(2);
      answers[1]!([free('x', [at(100), at(104)])]);
      await Promise.all(refreshes);
      expect(session.view().tracks).toHaveLength(2);
      expect(crates).toHaveBeenCalledTimes(2);
    });

    it('are listed again by themselves when that failed in the middle of a set', async () => {
      const x = free('x', [at(100), at(104)]);
      const { session, crates, wait, start } = await library(x);
      await start();
      crates.mockRejectedValueOnce(new SourceUnreachable('dropped'));
      await session.refresh();
      crates.mockClear();
      crates.mockResolvedValue([free('x', [at(100), at(104), at(102)])]);
      await wait(4);
      expect(session.view().message).toBe('Lost the connection');
      await wait(2);
      expect(session.view()).toMatchObject({ message: null, tracks: { length: 3 } });
      await wait(20);
      expect(crates).toHaveBeenCalledTimes(1);
    });

    it('fetch the next song at once when the library is back', async () => {
      const x = free('x', [at(100), at(104)]);
      const { session, read, start, list } = await library(x);
      read.mockImplementation(async (id) => {
        if (id === '104') throw new SourceUnreachable('asleep');
        return new ArrayBuffer(4);
      });
      await start();
      read.mockImplementation(async () => new ArrayBuffer(4));
      await list(x);
      await settle();
      expect(session.view()).toMatchObject({ next: { track: { id: '104' }, ready: true } });
    });

    it('all follow the order the listener chose, and their own until then', async () => {
      const songs = [at(100), at(150), at(104)];
      const chosen = { ...crateOf(songs), id: 'chosen' };
      const ids = () => session.view().tracks.map(({ id }) => id);
      const { session } = await library(free('x', songs), chosen, free('y', songs));
      expect(ids()).toEqual(['100', '104', '150']);
      session.openCrate('chosen');
      expect(ids()).toEqual(['100', '150', '104']);
      expect(session.choices.mixOrder).toBeUndefined();
      session.setMixOrder(false);
      session.openCrate('y');
      expect(ids()).toEqual(['100', '150', '104']);
      session.setMixOrder(true);
      session.openCrate('chosen');
      expect(ids()).toEqual(['100', '104', '150']);
      expect(session.choices).toEqual({ mixOrder: true, leaving: 'end', preset: 'blend' });
    });
  });

  it('open by themselves once there is something in them', async () => {
    const { session, crates } = await studio([]);
    crates.mockResolvedValue([crateOf([a])]);
    await session.refresh();
    expect(session.view()).toMatchObject({ canStart: true, message: null });
  });

  it('say that the library is away, and keep what they had', async () => {
    const { session, crates } = await studio([a]);
    crates.mockRejectedValueOnce(new SourceUnreachable('asleep'));
    await session.refresh();
    expect(session.view()).toMatchObject({ message: 'Lost the connection', canStart: true });
    await session.refresh();
    expect(session.view().message).toBeNull();
  });

  it('can be put in order once their tracks have been analysed', async () => {
    const { session, mixer, analyse, wait, start } = await studio([
      song('1'),
      song('2'),
      song('3'),
    ]);
    for (const bpm of [100, 150, 104])
      analyse.mockResolvedValueOnce(steadyTrack(bpm, { bars: 40 }));
    await start();
    while (analyse.mock.calls.length < 3) await wait(1);
    session.setMixOrder(true);
    await settle();
    // Track 2 is on. Its neighbours count as unknown no longer.
    expect(session.view().tracks.map(({ profile }) => profile?.grid.bpm)).toEqual([100, 150, 104]);
    expect(session.view().inMixOrder).toBe(true);
    expect(mixer.peakLoaded).toBe(2);
  });
});

describe('the sound', () => {
  it('is unlocked inside the tap that starts the set', async () => {
    const { session, resume } = await studio([song('a', at120)]);
    session.start();
    expect(resume).toHaveBeenCalledTimes(1);
  });

  it('pauses and goes on', async () => {
    const { session, resume, pause, start } = await studio([song('a', at120)]);
    await start();
    await session.setPaused(true);
    expect(pause).toHaveBeenCalledTimes(1);
    expect(session.view().paused).toBe(true);
    await session.setPaused(false);
    expect(resume).toHaveBeenCalledTimes(2);
    expect(session.view().paused).toBe(false);
  });

  it('follows the finger on the pad', async () => {
    const { session, mixer } = await studio([]);
    const movePad = vi.spyOn(mixer, 'movePad');
    session.movePad(-0.5, 1);
    expect(movePad).toHaveBeenCalledWith(-0.5, 1);
  });

  it('changes its style for the next mix', async () => {
    const { session, mixer, start } = await studio([song('a', at120), song('b', at120)]);
    await start();
    session.setPreset('glitch');
    session.mixNext();
    expect(session.view().preset).toBe('glitch');
    expect(mixer.commands.at(-1)).toMatchObject({ mix: { plan: { style: 'glitch' } } });
  });

  it('remembers how songs leave that the next one cannot overlap', async () => {
    const { session } = await studio([song('a', at120)]);
    expect(session.view().leaving).toBe('end');
    session.setLeaving('cooldown');
    expect(session.view().leaving).toBe('cooldown');
  });

  it('fades out before a set that starves lets go of its deck', async () => {
    const { mixer, read, wait, start } = await studio([song('a', at120), song('b', at120)]);
    holdBack(read, ['b']);
    const [fadeOut, unload] = [vi.spyOn(mixer, 'fadeOut'), vi.spyOn(mixer, 'unload')];
    await start();
    await wait(300);
    expect(fadeOut).toHaveBeenCalledExactlyOnceWith('A');
    expect(unload.mock.invocationCallOrder[0]).toBeGreaterThan(
      fadeOut.mock.invocationCallOrder[0]!,
    );
  });
});

it('forgets a download that arrives after the set has ended', async () => {
  const { session, mixer, read, wait, start } = await studio([song('a', at120), song('b', at120)]);
  const deliver = holdBack(read, ['b']);
  await start();
  await wait(300);
  expect(session.view().phase).toBe('IDLE');
  deliver('b');
  await settle();
  expect(mixer.loaded.size).toBe(0);
});

describe('the view', () => {
  it('counts down to a mix from the tap on', async () => {
    const { session, wait, start } = await studio([song('a', at120), song('b', at120)]);
    const seen: (string | null)[] = [];
    await start();
    await wait(10);
    session.subscribe(({ message }) => {
      if (message !== seen.at(-1)) seen.push(message);
    });
    session.mixNext();
    expect(session.view()).toMatchObject({
      canMixNext: false,
      locked: true,
      bpm: expect.closeTo(120),
    });
    await wait(24);
    expect(seen).toEqual([
      null,
      'Mixing in 4 bars',
      'Mixing in 3 bars',
      'Mixing in 2 bars',
      'Mixing in 1 bar',
      'Mixing',
      null,
    ]);
  });

  it('says that the next track is loading when it is asked for too early', async () => {
    const { session, read, start } = await studio([song('a', at120), song('b', at120)]);
    holdBack(read, ['b']);
    await start();
    session.mixNext();
    expect(session.view()).toMatchObject({ message: 'Loading next…', next: { ready: false } });
  });

  it('says so while a late track makes the last phrase repeat', async () => {
    const { session, read, wait, start } = await studio([song('a', at120), song('b', at120)]);
    holdBack(read, ['b']);
    await start();
    await wait(60);
    expect(session.view()).toMatchObject({ phase: 'HOLD_LOOP', message: 'Loading next…' });
  });

  it('stops saying so when the track is there and waits for its line', async () => {
    const { session, read, wait, start } = await studio([song('a', at120), song('b', at120)]);
    const deliver = holdBack(read, ['b']);
    await start();
    await wait(74);
    expect(session.view()).toMatchObject({ phase: 'HOLD_LOOP', message: 'Loading next…' });
    deliver('b');
    await settle();
    expect(session.view()).toMatchObject({
      phase: 'HOLD_LOOP',
      message: null,
      next: { ready: true },
    });
  });

  it('shows the tempo that is heard, not the one in the file', async () => {
    const next = steadyTrack(126, { bars: 40 });
    const { session, wait, start } = await studio([song('a', at120), song('b', next)]);
    await start();
    session.mixNext();
    await wait(25);
    expect(session.view()).toMatchObject({ live: { track: { id: 'b' } } });
    expect(session.view().bpm).toBeCloseTo(120, 6);
  });

  it('shows no tempo it does not trust', async () => {
    const drone = steadyTrack(120, { bars: 40, confidence: 0 });
    const { session, start } = await studio([song('a', drone)]);
    await start();
    expect(session.view().bpm).toBeNull();
  });

  it('shows where both tracks are and which part is mixed', async () => {
    const { session, wait, start } = await studio([song('a', at120), song('b', at120)]);
    await start();
    await wait(10);
    session.mixNext();
    await wait(1);
    const { live, next } = session.view();
    expect(live).toMatchObject({ lengthS: 80, positionS: expect.closeTo(10.8) });
    expect(live?.mixWindow).toEqual({ fromS: expect.closeTo(16), toS: expect.closeTo(32) });
    expect(next?.mixWindow).toEqual({ fromS: 0, toS: expect.closeTo(16) });
  });
});

it('starts with the choices of the last time, and with its own words for songs that will not play', async () => {
  const choices = { mixOrder: true, leaving: 'cooldown', preset: 'sweep' } as const;
  const { session, mixer, files, start } = await studio([song('bad', at120)], {
    ...choices,
    nothingPlays: 'None of them',
  });
  expect(session.choices).toEqual(choices);
  expect(session.view()).toMatchObject({ inMixOrder: true, leaving: 'cooldown', preset: 'sweep' });
  files.set('bad', new ArrayBuffer(8));
  mixer.brokenFiles.add(files.get('bad')!);
  await start();
  expect(session.view().message).toBe('None of them');
});

it('sends the pad home on a quarter beat, and back at once when nothing plays', async () => {
  const { session, mixer, wait, start } = await studio([song('a', at120)]);
  session.releasePad();
  expect(mixer.neutralAtS).toBe(0.1);
  await start();
  await wait(10);
  session.releasePad();
  expect(mixer.neutralAtS).toBeCloseTo(10.2, 9);
});

it('takes Build from the first press to the release', async () => {
  const { session, mixer, wait, start } = await studio([song('a', at120)]);
  await start();
  await wait(10);
  session.holdBuild(true);
  session.holdBuild(true);
  await wait(1);
  session.holdBuild(false);
  expect(mixer.commands.map(({ type }) => type)).toEqual(['play', 'startBuild', 'endBuild']);
});
