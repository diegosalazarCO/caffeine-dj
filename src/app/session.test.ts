import { describe, expect, it, vi } from 'vitest';
import { FakeMixer } from '../core/fake-mixer.ts';
import { SOUNDS, steadyTrack } from '../core/fake-tracks.ts';
import { seededRandom } from '../core/lib/random.ts';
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
const known = new Map<string, TrackAnalysis>();
const song = (id: string, analysis: TrackAnalysis): Track => {
  known.set(id, analysis);
  return { id, title: `Song ${id}`, profile: analysis };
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
  const crates = vi.fn(async (): Promise<Crate[]> => [crateOf(tracks)]);
  const source = {
    crates,
    async read(id: string): Promise<TrackFile> {
      return { audio: await read(id), analysis: known.get(id)! };
    },
  };
  const session = new Session({ mixer, source }, options);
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
  return { session, mixer, resume, pause, crates, read, files, wait, start };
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
    expect(session.view()).toMatchObject({
      canStart: false,
      message: 'There are no songs here yet',
    });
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

  it('plays on by itself after a silence, but after half an hour only when somebody starts it', async () => {
    const { session, mixer, read, wait, start } = await studio([
      song('a', at120),
      song('b', at120),
    ]);
    const isAsleep = async (): Promise<ArrayBuffer> => {
      throw new SourceUnreachable('asleep');
    };
    await start();
    session.mixNext();
    read.mockImplementation(isAsleep);
    await wait(300);
    expect(session.view()).toMatchObject({ phase: 'ANALYZING', message: 'Lost the connection' });
    expect(mixer.loaded.size).toBe(0);
    read.mockImplementation(async () => new ArrayBuffer(4));
    await wait(5);
    expect(session.view()).toMatchObject({ phase: 'CRUISING', live: { track: { id: 'a' } } });

    session.mixNext();
    read.mockImplementation(isAsleep);
    await wait(300 + 1800);
    expect(session.view()).toMatchObject({ phase: 'IDLE', canStart: true });
    expect(mixer.loaded.size).toBe(0);
    read.mockImplementation(async () => new ArrayBuffer(4));
    await start();
    expect(session.view()).toMatchObject({ phase: 'CRUISING', live: { track: { id: 'a' } } });
    expect(mixer.peakLoaded).toBe(2);
  });
});

describe('the crates', () => {
  const [a, b, c] = [song('a', at120), song('b', at120), song('c', at120)];

  it('take over what is new without touching the next track', async () => {
    const { session, crates, read, wait, start } = await studio([a, b]);
    await start();
    crates.mockResolvedValue([crateOf([a, b, c])]);
    await session.refresh();
    expect(session.view().tracks).toHaveLength(3);
    await wait(85);
    expect(readIds(read)).toEqual(['a', 'b', 'c']);
  });

  it('are ready once there is something in them', async () => {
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
});

describe('the sound', () => {
  it('is unlocked inside the tap that starts the set', async () => {
    const { session, resume } = await studio([song('a', at120)]);
    session.start();
    expect(resume).toHaveBeenCalledTimes(1);
  });

  it('pauses and goes on', async () => {
    const { session, resume, pause, start } = await studio([song('a', at120)]);
    // A set can end while it is paused, when no song comes.
    await session.setPaused(true);
    await start();
    expect(session.view().paused).toBe(false);
    await session.setPaused(true);
    expect(pause).toHaveBeenCalledTimes(2);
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

  it('has the band get ready for the genres it may lead between, and stops that with another style', async () => {
    const songs = [
      song('a', steadyTrack(120, { bars: 40, sound: SOUNDS.rock })),
      song('b', steadyTrack(124, { bars: 40, sound: SOUNDS.house })),
      song('c', steadyTrack(120, { bars: 40, sound: SOUNDS.rock })),
    ];
    const { session, mixer, wait, start } = await studio(songs);
    await start();
    expect(mixer.bands).toEqual([[], ['rock', 'house']]);
    session.setPreset('blend');
    session.setPreset('auto');
    expect(mixer.bands.slice(2)).toEqual([[], ['rock', 'house']]);
    // Once the mix is sent, its sounds stay.
    session.mixNext();
    session.setPreset('blend');
    expect(mixer.bands).toHaveLength(4);
    await wait(60);
    expect(mixer.bands.length).toBeGreaterThan(4);
  });

  it('has the band ready when Mix Next needs it, because the two songs fit in no other way', async () => {
    const { session, mixer, wait, start } = await studio([
      song('a', steadyTrack(120, { bars: 80, sound: SOUNDS.rock })),
      song('b', steadyTrack(95, { bars: 40, sound: SOUNDS.rock })),
    ]);
    await start();
    expect(mixer.bands).toEqual([[], ['rock']]);
    await wait(40);
    session.mixNext();
    await wait(8);
    expect(mixer.commands.at(-1)).toMatchObject({ mix: { plan: { style: 'bridge' } } });
    expect(mixer.bands).toHaveLength(2);
  });

  it('remembers how songs leave that the next one cannot overlap', async () => {
    const { session } = await studio([song('a', at120)]);
    expect(session.view().leaving).toBe('end');
    session.setLeaving('cooldown');
    expect(session.view().leaving).toBe('cooldown');
  });

  it('fades a song out that nothing follows, before its deck is freed or another song begins', async () => {
    const { mixer, wait, start } = await studio([song('a', at120), song('b', at120)]);
    let [decoded, faded] = [() => {}, () => {}];
    const load = mixer.load.bind(mixer);
    vi.spyOn(mixer, 'load').mockImplementation(async (deck, file) => {
      await load(deck, file);
      if (deck === 'B') await new Promise<void>((done) => (decoded = done));
    });
    const fadeOut = vi
      .spyOn(mixer, 'fadeOut')
      .mockImplementation(() => new Promise((done) => (faded = done)));
    const plays = () => mixer.commands.filter(({ type }) => type === 'play').length;
    await start();
    // The other song is ready just when this one runs out.
    await wait(196);
    decoded();
    await settle();
    expect(fadeOut).toHaveBeenCalledExactlyOnceWith('A');
    expect([...mixer.loaded]).toEqual(['A', 'B']);
    expect(plays()).toBe(1);
    faded();
    await settle();
    expect(plays()).toBe(2);
  });
});

it('forgets a download that arrives after the set has ended', async () => {
  const { session, mixer, read, wait, start } = await studio([song('a', at120), song('b', at120)]);
  const deliver = holdBack(read, ['b']);
  await start();
  await wait(300 + 1800);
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
    session.setPreset('blend');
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
      'Blending',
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
    await wait(63);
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
    expect(session.view().live).toMatchObject({
      ...{ beat: null, bpm: null, beatsPerBar: 4 },
      liftBars: [],
    });
  });

  it('tells where the song gets fuller, once it is loaded and unless its beat is a guess', async () => {
    const cues = { dropBar: 16, liftBars: [8, 16] };
    const lifting = steadyTrack(120, { bars: 40, cues });
    const drone = steadyTrack(120, { bars: 40, cues, confidence: 0 });
    for (const [track, liftBars] of [
      [lifting, [8, 16]],
      [drone, []],
    ] as const) {
      const { session, start } = await studio([song('a', track), song('b', lifting)]);
      await start();
      expect(session.view().live!.liftBars).toEqual(liftBars);
    }
  });

  it('counts the beats that are heard, for what moves with them', async () => {
    const waltz = steadyTrack(126, { bars: 40, beatsPerBar: 3, firstDownbeatS: 0.3 });
    const { session, wait, start } = await studio([song('a', at120), song('b', waltz)]);
    await start();
    await wait(10);
    const { live, next } = session.view();
    expect(live).toMatchObject({ beat: expect.closeTo(2 * live!.positionS), beatsPerBar: 4 });
    // The next one is silent, so it has no beat yet.
    expect(next).toMatchObject({ beat: null, beatsPerBar: 3 });
    session.mixNext();
    await wait(1);
    // Once it is on a deck it counts in, so nothing that moves with it has to guess how fast it is.
    const [early, late] = [session.view().next!.beat!, (await wait(1), session.view().next!.beat!)];
    expect(session.view().phase).toBe('PHASE_LOCKING');
    expect(late).toBeLessThan(0);
    expect(late - early).toBeCloseTo(126 / 60);
    await wait(18);
    const heard = session.view().live!;
    expect(heard.track.id).toBe('b');
    expect(heard.beat).toBeCloseTo(((heard.positionS - 0.3) * 126) / 60);
    expect(heard.bpm).toBeCloseTo(126);
  });

  it('counts with our own band while that leads from one song to the next', async () => {
    const [rock, house] = [
      steadyTrack(120, { bars: 40, sound: SOUNDS.rock }),
      steadyTrack(150, { bars: 40, sound: SOUNDS.house }),
    ];
    const { session, mixer, wait, start } = await studio([song('a', rock), song('b', house)]);
    await start();
    const beats: number[] = [];
    const speeds: number[] = [];
    const arriving: number[] = [];
    const shares: number[] = [];
    while (session.view().live!.track.id === 'a') {
      await wait(0.25);
      const { live, next, message } = session.view();
      if (message !== 'Jamming' || live!.track.id !== 'a') continue;
      beats.push(live!.beat!);
      speeds.push(live!.bpm!);
      arriving.push(next!.beat!);
      shares.push(session.view().mix!.share);
    }
    const mix = mixer.commands.flatMap((c) => (c.type === 'mix' ? [c.mix] : []))[0]!;
    // The next song counts the same beats, and is at its own when it stands alone.
    for (const [i, beat] of arriving.entries())
      expect(beat - beats[i]!).toBeCloseTo(arriving[0]! - beats[0]!, 9);
    const { beat, positionS } = session.view().live!;
    expect(beat).toBeCloseTo(positionS * 2.5);
    expect(beat! - arriving.at(-1)!).toBeCloseTo(0.25 * 2.5, 1);
    // The song is over after a few bars, but the mix is not.
    expect(session.view().mix).toBeNull();
    expect(shares[0]).toBeLessThan(0.02);
    expect(shares.at(-1)).toBeGreaterThan(0.98);
    for (const [i, share] of shares.slice(1).entries())
      expect(share - shares[i]!).toBeCloseTo(0.25 / (mix.endS - mix.startS), 6);
    // It goes on counting where the song was, and follows the tempo from the first song to the second.
    expect(beats[0]).toBeGreaterThanOrEqual(24);
    expect(beats.at(-1)! - beats[0]!).toBeGreaterThan(mix.plan.beats - 2);
    expect(speeds[0]).toBeCloseTo(120);
    expect(speeds.at(-1)).toBeCloseTo(150);
    for (const [i, bpm] of speeds.slice(1).entries())
      expect(bpm).toBeGreaterThan(speeds[i]! - 1e-6);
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
  const choices = {
    wish: { moods: [], leftOut: ['gone'] },
    leaving: 'cooldown',
    preset: 'sweep',
  } as const;
  const { session, mixer, files, start } = await studio([song('bad', at120)], {
    ...choices,
    nothingPlays: 'None of them',
  });
  expect(session.choices).toEqual(choices);
  expect(session.view()).toMatchObject(choices);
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

it('hears the song that plays apart from the one that is mixed in', async () => {
  const { session, mixer, wait, start } = await studio([song('a', at120), song('b', at120)]);
  const [A, B] = [new Float32Array([1]), new Float32Array([2])];
  Object.assign(mixer.sound, { A, B });
  mixer.speakerLagS = 0.2;
  expect(session.hear()).toEqual({ live: null, next: null, lagS: 0.2 });
  await start();
  await wait(2);
  // The other deck holds a song already, but nobody hears it yet.
  expect(session.hear()).toEqual({ live: { id: 'A a', powers: A }, next: null, lagS: 0.2 });
  session.mixNext();
  for (let s = 0; session.view().phase !== 'TRANSITIONING' && s < 120; s++) await wait(1);
  expect(session.hear()).toMatchObject({
    live: { id: 'A a', powers: A },
    next: { id: 'B b', powers: B },
  });
  for (let s = 0; session.view().phase === 'TRANSITIONING' && s < 120; s++) await wait(1);
  expect(session.hear()).toMatchObject({ live: { id: 'B b', powers: B }, next: null });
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

describe('when the other DJ takes over', () => {
  /** The real mixer takes 2 s of audio time to fade a deck out. */
  const slowFades = (mixer: FakeMixer) => {
    const fades: { deck: string; done: () => void }[] = [];
    vi.spyOn(mixer, 'fadeOut').mockImplementation(
      (deck) => new Promise((done) => fades.push({ deck, done })),
    );
    return fades;
  };

  it('fades out what sounds and empties both decks, the silent one at once', async () => {
    const { session, mixer, wait, start } = await studio([song('a', at120), song('b', at120)]);
    await start();
    await wait(10);
    expect(session.songsHeld).toBe(2);
    const fades = slowFades(mixer);
    const gone = vi.fn();
    void session.leave().then(gone);
    await settle();
    expect(fades.map(({ deck }) => deck)).toEqual(['A']);
    expect([...mixer.loaded]).toEqual(['A']);
    expect(session.songsHeld).toBe(1);
    expect(session.view()).toMatchObject({ phase: 'IDLE', live: null, next: null, message: null });
    expect(gone).not.toHaveBeenCalled();
    fades[0]!.done();
    await settle();
    expect(gone).toHaveBeenCalledTimes(1);
    expect(mixer.loaded.size).toBe(0);
    expect(session.songsHeld).toBe(0);
  });

  it('fades both songs of a mix out together', async () => {
    const { session, mixer, wait, start } = await studio([song('a', at120), song('b', at120)]);
    await start();
    session.setPreset('blend');
    session.mixNext();
    for (let s = 0; session.view().phase !== 'TRANSITIONING' && s < 60; s++) await wait(1);
    const fades = slowFades(mixer);
    void session.leave();
    await settle();
    expect(fades.map(({ deck }) => deck)).toEqual(['A', 'B']);
    for (const { done } of fades) done();
    await settle();
    expect(mixer.loaded.size).toBe(0);
  });

  it('can start again afterwards, with everything that was chosen, and goes on in the crate', async () => {
    const tracks = [song('a', at120), song('b', at120), song('c', at120)];
    const { session, mixer, read, start } = await studio(tracks);
    session.setPreset('glitch');
    session.setLeaving('cooldown');
    await start();
    await session.leave();
    expect(session.view()).toMatchObject({ canStart: true, preset: 'glitch', leaving: 'cooldown' });
    await start();
    // The song that waited keeps its turn.
    expect(readIds(read)).toEqual(['a', 'b', 'b', 'c']);
    expect(session.view()).toMatchObject({ phase: 'CRUISING', live: { track: { id: 'b' } } });
    expect(mixer.peakLoaded).toBe(2);
  });

  it('lets go of the sounds of our own band, and gets them again for the same two genres', async () => {
    const [rock, house] = [
      steadyTrack(120, { bars: 40, sound: SOUNDS.rock }),
      steadyTrack(150, { bars: 40, sound: SOUNDS.house }),
    ];
    const { session, mixer, start } = await studio([song('a', rock), song('b', house)]);
    await start();
    expect(mixer.bands.at(-1)).toEqual(['rock', 'house']);
    await session.leave();
    expect(mixer.bands.at(-1)).toEqual([]);
    await start();
    expect(mixer.bands.at(-1)).toEqual(expect.arrayContaining(['rock', 'house']));
  });

  it('starts anew behind the fade when somebody changes their mind', async () => {
    const { session, mixer, start } = await studio([song('a', at120), song('b', at120)]);
    await start();
    const fades = slowFades(mixer);
    void session.leave();
    await start();
    expect(session.view().phase).toBe('ANALYZING');
    fades[0]!.done();
    await settle();
    expect(session.view()).toMatchObject({ phase: 'CRUISING', live: { track: { id: 'b' } } });
    expect(mixer.peakLoaded).toBe(2);
  });

  it('forgets a song that is still on its way', async () => {
    const { session, mixer, read, wait, start } = await studio([
      song('a', at120),
      song('b', at120),
    ]);
    const deliver = holdBack(read, ['b']);
    await start();
    await session.leave();
    deliver('b');
    await wait(10);
    expect(session.view().phase).toBe('IDLE');
    expect(mixer.loaded.size).toBe(0);
  });

  it('cannot go while a song is being unpacked, nor while our own band plays', async () => {
    const [rock, house] = [
      steadyTrack(120, { bars: 40, sound: SOUNDS.rock }),
      steadyTrack(150, { bars: 40, sound: SOUNDS.house }),
    ];
    const { session, mixer, wait, start } = await studio([song('a', rock), song('b', house)]);
    expect(session.canLeave).toBe(true);
    let unpacked = () => {};
    const load = mixer.load.bind(mixer);
    vi.spyOn(mixer, 'load').mockImplementation(async (deck, file) => {
      await load(deck, file);
      if (deck === 'B') await new Promise<void>((done) => (unpacked = done));
    });
    await start();
    expect(session.canLeave).toBe(false);
    unpacked();
    await settle();
    expect(session.canLeave).toBe(true);
    const seen = new Map<string | null, boolean>();
    while (session.view().live!.track.id === 'a') {
      await wait(0.25);
      seen.set(session.view().message, session.canLeave);
    }
    expect(seen.get(null)).toBe(true);
    expect(seen.get('Jamming')).toBe(false);
  });
});
