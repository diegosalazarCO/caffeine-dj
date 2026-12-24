// The studio: a library that grows, and a listener who picks moods.
import { describe, expect, it, vi } from 'vitest';
import { FakeMixer } from '../core/fake-mixer.ts';
import { steadyTrack } from '../core/fake-tracks.ts';
import { MOODS, type Mood } from '../core/mood.ts';
import { SourceUnreachable, type Crate, type Track } from '../core/ports.ts';
import { profileOf } from '../core/profile.ts';
import type { TrackAnalysis } from '../core/track.ts';
import { REMIX_PREFIX, SECTION, toggledSection } from '../core/wish.ts';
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
  const session = new Session({ mixer, source: { crates: list, read } }, options);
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

  it('has every song once, in the file that has been analysed', async () => {
    const twin = (id: string) => at(100, { id, songId: 'same' });
    const { listed, session, refresh } = await studio([
      crate('x', unknown(twin('new')), at(102)),
      crate('y', twin('known'), twin('late')),
    ]);
    expect(listed().toSorted()).toEqual(['102', 'known']);
    // What is left out does not come back through its twin.
    session.setWish({ leftOut: ['y'] });
    await refresh(crate('x', unknown(twin('new')), at(103)), crate('y', twin('known')));
    expect(listed().toSorted()).toEqual(['103', 'new']);
  });

  it('has a song once when there are several videos of it, and the search has them all', async () => {
    const named = (title: string, artist: string) => ({ title, artist });
    const album = at(100, { id: 'album', songId: 'v1', ...named('The Song', 'A Band') });
    const video = at(100, { id: 'video', songId: 'v2', ...named('The song!', 'A BAND') });
    const again = at(100, { id: 'again', songId: 'v2', ...named('The song!', 'A BAND') });
    const live = at(100, { id: 'live', songId: 'v3', ...named('The Song (Live)', 'A Band') });
    const { session, listed, reads, start } = await studio([
      crate('x', unknown(album), video),
      crate('y', again, live),
    ]);
    expect(session.view().songs).toBe(2);
    expect(listed().toSorted()).toEqual(['live', 'video']);
    const found = session.search('the song').map(({ id }) => id);
    expect(found.toSorted()).toEqual(['album', 'live', 'video']);
    await start();
    // The version that was tapped is the one that plays.
    session.queueNext(session.search('song a band').find(({ id }) => id === 'album')!);
    await settle();
    expect(listed()).toEqual(['video', 'album', 'live']);
    expect(reads().at(-1)).toBe('album');
  });

  describe('knows a song by its name', () => {
    const named = { title: 'The Song', artist: 'A Band' };
    const album = at(100, { id: 'album', songId: 'v1', ...named });
    const video = at(100, { id: 'video', songId: 'v2', ...named });
    const others = [101, 102, 103, 104].map((bpm) => at(bpm));

    it('when it is tapped as it stands in a playlist', async () => {
      const { session, listed, start } = await studio([crate('x', ...others, album, video)]);
      await start();
      session.queueNext(video);
      await settle();
      expect(listed().slice(0, 2)).toEqual(['101', 'video']);
      expect(listed()).not.toContain('album');
    });

    it('when only another file of it is left', async () => {
      const { session, listed, refresh, start } = await studio([
        crate('x', ...others, album, video),
      ]);
      await start();
      session.queueNext(others[3]!);
      session.queueNext(album);
      expect(listed().slice(0, 3)).toEqual(['101', '104', 'album']);
      await refresh(crate('x', ...others, video));
      expect(listed().slice(0, 3)).toEqual(['101', '104', 'video']);
    });
  });

  it('cannot start with a tapped song alone', async () => {
    const { session } = await studio([crate('x', ...songs)], {
      wish: { moods: [THREE], leftOut: [] },
    });
    session.queueNext(songs[0]!);
    expect(session.view().canStart).toBe(false);
  });

  it('never plays a song without analysis for a mood, and says so when a mood has none', async () => {
    const { session, listed } = await studio([crate('x', unknown(at(100, inMood(ONE))), at(102))]);
    expect(session.view()).toMatchObject({ canStart: true, songs: 2 });
    session.setWish({ moods: [ONE] });
    expect(session.view()).toMatchObject({
      canStart: false,
      songs: 0,
      message: 'No songs for this mood yet',
    });
    expect(listed()).toEqual([]);
    session.setWish({ moods: [ONE, THREE] });
    expect(session.view().message).toBe('No songs for these moods yet');
    session.start();
    expect(session.view().phase).toBe('IDLE');
  });

  it('goes on with the songs from before while nothing fits, until something does', async () => {
    const { session, reads, listed, refresh, wait, start } = await studio([crate('x', ...songs)], {
      wish: { moods: [ONE], leftOut: [] },
    });
    await start();
    session.setWish({ moods: [THREE] });
    expect(session.view()).toMatchObject({
      songs: 0,
      message: 'No songs for this mood yet',
      next: { track: { id: '104' } },
    });
    await wait(110);
    while (session.view().phase !== 'CRUISING') await wait(1);
    expect(new Set(reads())).toEqual(new Set(['100', '104']));
    await refresh(crate('x', ...songs, at(103, inMood(THREE))));
    expect(session.view()).toMatchObject({ songs: 1, next: { track: { id: '103' } } });
    expect(session.view().message).not.toBe('No songs for this mood yet');
    expect(listed().slice(1)).toEqual(['103']);
  });

  describe('goes on with any song rather than fall silent', () => {
    const [x, y] = [crate('x', at(100), at(102), at(104)), crate('y', at(106), at(108))];
    const fourSongs = 4 * 80;

    it('when nothing fits any more before the first song is there', async () => {
      const { session, read, listed, wait, start } = await studio([x]);
      let deliver = () => {};
      read.mockImplementationOnce(
        (id) =>
          new Promise((resolve) => {
            deliver = () => resolve({ audio: new ArrayBuffer(4), analysis: analyses.get(id)! });
          }),
      );
      await start();
      session.setWish({ leftOut: ['x'] });
      expect(listed()).toEqual(['100']);
      deliver();
      await wait(fourSongs);
      expect(session.view().songs).toBe(0);
      expect(session.view().phase).not.toBe('IDLE');
    });

    it('when no song that fits will play, and says so', async () => {
      const { session, mixer, read, reads, refresh, wait, start } = await studio([x, y]);
      const broken = new ArrayBuffer(8);
      mixer.brokenFiles.add(broken);
      read.mockImplementation(async (id) => ({
        audio: id === '106' || id === '108' ? broken : new ArrayBuffer(4),
        analysis: analyses.get(id)!,
      }));
      await start();
      session.setWish({ leftOut: ['x'] });
      await settle();
      expect(session.view()).toMatchObject({
        songs: 2,
        message: 'These songs will not play',
        next: { ready: true },
      });
      // What is new and does not help leaves the next song alone.
      const asked = reads().length;
      await refresh({ ...x, tracks: [...x.tracks, at(105)] }, y);
      expect(reads()).toHaveLength(asked);
      await wait(fourSongs);
      while (session.view().phase !== 'CRUISING') await wait(1);
      await refresh(x, { ...y, tracks: [...y.tracks, at(107)] });
      expect(session.view()).toMatchObject({ message: null, next: { track: { id: '107' } } });
    });

    it('when the last song that fits is deleted', async () => {
      const { session, refresh, wait, start } = await studio([x, crate('y', at(106))], {
        wish: { moods: [], leftOut: ['x'] },
      });
      await start();
      await refresh(x, crate('y'));
      await wait(fourSongs);
      expect(session.view().phase).not.toBe('IDLE');
    });
  });

  it('takes whatever comes when the library was empty for a while', async () => {
    const { session, refresh, wait, start } = await studio([crate('x', at(100)), crate('y')], {
      wish: { moods: [], leftOut: ['y'] },
    });
    await start();
    await refresh(crate('x'), crate('y'));
    await wait(120);
    expect(session.view().next).toBeNull();
    await refresh(crate('x'), crate('y', at(106)));
    expect(session.view()).toMatchObject({ songs: 0, next: { track: { id: '106' }, ready: true } });
  });

  it('can start again when the library was empty for so long that the music ran out', async () => {
    const { session, refresh, wait, start } = await studio([crate('x', at(100))]);
    await start();
    await refresh(crate('x'));
    await wait(300);
    expect(session.view()).toMatchObject({ phase: 'IDLE', canStart: false });
    await refresh(crate('x', at(100)));
    expect(session.view()).toMatchObject({
      canStart: true,
      message: 'The next track never arrived',
    });
  });

  it('can start with the one song that fits, also when it was the last one to play', async () => {
    const { session, list, read, wait, start } = await studio(
      [crate('x', at(100)), crate('y', at(102))],
      { wish: { moods: [], leftOut: ['y'] } },
    );
    await start();
    for (const answer of [list, read]) answer.mockRejectedValue(new SourceUnreachable('asleep'));
    await wait(400 + 1800);
    expect(session.view().phase).toBe('IDLE');
    session.setWish({ leftOut: [] });
    session.setWish({ leftOut: ['y'] });
    expect(session.view()).toMatchObject({ canStart: true, songs: 1 });
    read.mockImplementation(async (id) => ({
      audio: new ArrayBuffer(4),
      analysis: analyses.get(id)!,
    }));
    await start();
    expect(session.view()).toMatchObject({ phase: 'CRUISING', live: { track: { id: '100' } } });
  });

  it('is part of the choices, and a wish that is the same changes nothing', async () => {
    const wish = { moods: [ONE], leftOut: ['gone'] };
    const { session, reads, start } = await studio([crate('x', ...songs)], { wish });
    expect(session.choices.wish).toEqual(wish);
    await start();
    session.setWish({ moods: [ONE] });
    await settle();
    expect(reads()).toHaveLength(2);
    session.setWish({ leftOut: [] });
    expect(session.choices.wish).toEqual({ moods: [ONE], leftOut: [] });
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

describe('the section', () => {
  const [carols, dances] = [`${SECTION.prefix}Carols`, `${SECTION.prefix}Dances`];
  const usual = crate('Rock', at(100, inMood(ONE)), at(102, inMood(TWO)));
  const special = [
    crate(carols, at(104, inMood(TWO))),
    crate(dances, at(106, inMood(TWO, THREE)), at(108)),
  ];
  const all = [usual, ...special];
  const toggle = ({ session }: Awaited<ReturnType<typeof studio>>) =>
    session.setWish(toggledSection(session.view().wish));

  it('is there only when the library has songs for it', async () => {
    const { session, refresh } = await studio([
      usual,
      crate(SECTION.label, at(110)),
      crate(`My ${carols}`, at(111)),
      crate(dances),
    ]);
    expect(session.view().section).toBeNull();
    await refresh(...all);
    expect(session.view().section).toEqual({ on: false, songs: 3 });
    await refresh(usual);
    expect(session.view().section).toBeNull();
  });

  it('plays nothing but its songs, and everything again when it is turned off', async () => {
    const set = await studio(all);
    expect(set.session.view().songs).toBe(5);
    toggle(set);
    expect(set.session.view()).toMatchObject({ songs: 3, section: { on: true, songs: 3 } });
    expect(set.listed().toSorted()).toEqual(['104', '106', '108']);
    await set.start();
    await set.wait(600);
    expect(set.reads().length).toBeGreaterThan(5);
    expect(set.reads()).not.toEqual(expect.arrayContaining([expect.stringMatching(/10[02]/)]));
    toggle(set);
    expect(set.session.view()).toMatchObject({ songs: 5, section: { on: false, songs: 3 } });
  });

  it('lets the live song play on when it is turned on, and then begins', async () => {
    const set = await studio(all, { wish: { moods: [ONE], leftOut: [] } });
    await set.start();
    toggle(set);
    await settle();
    const { live, next } = set.session.view();
    expect(live!.track.id).toBe('100');
    expect(['104', '106', '108']).toContain(next!.track.id);
  });

  it('begins with all of its songs whatever the mood was, and gives that back afterwards', async () => {
    // Nothing in the section is in this mood.
    const set = await studio(all, { wish: { moods: [ONE], leftOut: [] } });
    toggle(set);
    expect(set.session.view()).toMatchObject({ canStart: true, songs: 3, wish: { moods: [] } });
    set.session.setWish({ moods: [THREE] });
    expect(set.listed()).toEqual(['106']);
    toggle(set);
    expect(set.session.view().wish).toMatchObject({ moods: [ONE], leftOut: [] });
    expect(set.listed()).toEqual(['100']);
    // The other night was another party.
    toggle(set);
    expect(set.session.view()).toMatchObject({ songs: 3, wish: { moods: [] } });
  });

  it('counts the moods of its own songs only', async () => {
    const set = await studio(all);
    const counts = () => [ONE, TWO, THREE].map((mood) => set.session.view().moods.get(mood));
    expect(counts()).toEqual([1, 3, 1]);
    toggle(set);
    expect(counts()).toEqual([0, 2, 1]);
  });

  it('has switches of its own, and the usual ones come back', async () => {
    // Kept out of the usual mix, it is still one tap away.
    const set = await studio(all, { wish: { moods: [], leftOut: [carols, dances] } });
    expect(set.listed().toSorted()).toEqual(['100', '102']);
    expect(set.session.view().section).toEqual({ on: false, songs: 3 });
    toggle(set);
    expect(set.session.view()).toMatchObject({ songs: 3, wish: { leftOut: [] } });
    set.session.setWish({ leftOut: [carols] });
    expect(set.session.view()).toMatchObject({ songs: 2, section: { on: true, songs: 2 } });
    toggle(set);
    expect(set.session.view()).toMatchObject({
      songs: 2,
      wish: { leftOut: [carols, dances] },
      section: { on: false, songs: 2 },
    });
    expect(set.listed().toSorted()).toEqual(['100', '102']);
    toggle(set);
    expect(set.listed().toSorted()).toEqual(['106', '108']);
  });

  it('gets a new playlist beside the others, also when all are kept out of the usual mix', async () => {
    const set = await studio(all, { wish: { moods: [], leftOut: [carols, dances] } });
    toggle(set);
    await set.refresh(...all, crate(`${SECTION.prefix}New`, at(112)));
    expect(set.session.view()).toMatchObject({ songs: 4, section: { on: true, songs: 4 } });
  });

  it('can be turned on and off with all of its playlists left out, and says so', async () => {
    const set = await studio(all);
    toggle(set);
    set.session.setWish({ leftOut: [carols, dances] });
    expect(set.session.view()).toMatchObject({
      canStart: false,
      message: 'Every playlist is left out',
      section: { on: true, songs: 0 },
    });
    toggle(set);
    expect(set.session.view()).toMatchObject({ canStart: true, songs: 5 });
  });

  it('has a song that another playlist has as well', async () => {
    const twin = (id: string) => at(104, { id, songId: 'same' });
    const set = await studio([crate('Rock', twin('a'), at(100)), crate(carols, twin('b'))]);
    expect(set.session.view()).toMatchObject({ songs: 2, section: { songs: 1 } });
    toggle(set);
    expect(set.listed()).toEqual(['b']);
  });

  describe('when its playlists are gone', () => {
    it('is turned off, and does not come back by itself with new ones', async () => {
      const set = await studio(all, { wish: { moods: [ONE], leftOut: [] } });
      toggle(set);
      await set.start();
      await set.refresh(usual);
      expect(set.session.view()).toMatchObject({ songs: 1, section: null, wish: { moods: [ONE] } });
      expect(set.session.view().next?.track.id).toBe('100');
      await set.refresh(...all);
      expect(set.session.view()).toMatchObject({ songs: 1, section: { on: false, songs: 3 } });
    });

    it('keeps the songs that were tapped when they only got another folder', async () => {
      const songs = (folder: string) =>
        [104, 106, 108, 109].map((bpm) => at(bpm, { id: `${folder} ${bpm}`, songId: `${bpm}` }));
      const old = songs('old');
      const set = await studio([usual, crate(carols, ...old)]);
      toggle(set);
      await set.start();
      for (const song of old.slice(1)) set.session.queueNext(song);
      await set.refresh(usual, crate('Carols', ...songs('new')));
      expect(set.session.view()).toMatchObject({ section: null, songs: 6 });
      // The first one that was tapped had been loaded already.
      expect(set.listed().slice(2, 4)).toEqual(['new 108', 'new 109']);
      await set.wait(600);
      expect(set.reads().filter((id) => id.startsWith('old'))).toHaveLength(2);
    });

    it('is turned off as well when that happened while the page was closed', async () => {
      const set = await studio(all);
      toggle(set);
      const later = await studio([usual], { wish: set.session.choices.wish! });
      expect(later.session.view()).toMatchObject({ canStart: true, songs: 2, section: null });
    });

    it('waits for a library that is empty for a moment', async () => {
      const set = await studio(all);
      toggle(set);
      await set.refresh();
      await set.refresh(...all);
      expect(set.session.view()).toMatchObject({ songs: 3, section: { on: true } });
    });
  });

  it('is there before the first listing when it was there the last time', async () => {
    const before = await studio(all);
    toggle(before);
    const ports = { mixer: new FakeMixer(), source: { crates: before.list, read: before.read } };
    const session = new Session(ports, before.session.choices);
    expect(session.view().section).toEqual({ on: true, songs: 0 });
    await session.refresh();
    expect(session.view()).toMatchObject({ songs: 3, section: { on: true, songs: 3 } });
  });
});

describe('the two DJs', () => {
  const remix = (name: string, ...bpms: number[]): Crate => ({
    ...crate(REMIX_PREFIX + name, ...bpms.map((bpm) => at(bpm))),
    keepOrder: true,
  });
  const [carols, metal] = [remix('Carols', 130, 129, 128), remix('Metal', 140, 141)];
  const usual = crate('Rock', at(100, inMood(ONE)), at(102, inMood(TWO)));
  const special = crate(`${SECTION.prefix}Dances`, at(104));
  const all = [usual, special, carols, metal];
  const choose = (
    { session }: Awaited<ReturnType<typeof studio>>,
    on: boolean,
    ...chosen: readonly Crate[]
  ) => session.setWish({ remixer: { on, chosen: chosen.map(({ id }) => id) } });

  it('are there only when the library has remixes', async () => {
    const { session, refresh } = await studio([usual, remix('Nothing yet')]);
    expect(session.view().wish.remixer).toBeUndefined();
    await refresh(...all);
    expect(session.view().wish.remixer).toEqual({ on: false, chosen: [] });
    await refresh(usual);
    expect(session.view().wish.remixer).toBeUndefined();
  });

  it('do not play what belongs to the other', async () => {
    const set = await studio(all);
    expect(set.listed().toSorted()).toEqual(['100', '102', '104']);
    choose(set, true);
    expect(set.listed()).toEqual(['130', '129', '128', '140', '141']);
    expect(set.session.view()).toMatchObject({ songs: 5, section: { on: false, songs: 1 } });
    choose(set, false);
    expect(set.session.view()).toMatchObject({ songs: 3, section: { on: false, songs: 1 } });
  });

  it('play the parts of the chosen remix in their order', async () => {
    const set = await studio(all);
    choose(set, true, carols);
    expect(set.session.view().songs).toBe(3);
    await set.start();
    await set.wait(300);
    expect(set.reads().slice(0, 3)).toEqual(['130', '129', '128']);
  });

  it('play several chosen remixes, one after the other', async () => {
    const dance = remix('Dance', 120, 121);
    const set = await studio([...all, dance]);
    choose(set, true, metal, carols);
    expect(set.listed()).toEqual(['130', '129', '128', '140', '141']);
    await set.refresh(usual, carols, metal);
    expect(set.session.view().wish.remixer!.chosen).toEqual([metal.id, carols.id]);
    await set.refresh(usual, metal, dance);
    expect(set.listed()).toEqual(['140', '141']);
  });

  it('go on with the remix that plays when all of them may play again', async () => {
    const set = await studio(all);
    choose(set, true, metal);
    await set.start();
    choose(set, true);
    await settle();
    const { live, next } = set.session.view();
    expect([live!.track.id, next!.track.id]).toEqual(['140', '141']);
    const coming = set.listed().filter((id) => id !== '140');
    expect(coming.slice(0, 4)).toEqual(['141', '130', '129', '128']);
  });

  it('lead from part to part without a trick, from the first bar to the last', async () => {
    const set = await studio(all, { preset: 'auto' });
    // As the Mac hears them: with moments in the middle to jump to and to leave at.
    for (const id of ['130', '129', '128']) {
      const cues = { mixInBar: 8, dropBar: 24, liftBars: [16, 24], mixOutBar: 24, outroBar: 32 };
      analyses.set(id, { ...analyses.get(id)!, cues });
    }
    choose(set, true, carols);
    await set.start();
    await set.wait(160);
    const mixes = set.mixer.commands.flatMap((command) =>
      command.type === 'mix' ? command.mix : [],
    );
    expect(mixes.length).toBeGreaterThanOrEqual(2);
    for (const { plan, incoming } of mixes) {
      expect(['blend', 'relay']).toContain(plan.style);
      expect(incoming.segments[0]!.sourceS).toBeCloseTo(steadyTrack(130).grid.firstDownbeatS, 1);
    }
    expect(set.mixer.commands.map(({ type }) => type)).not.toContain('touch');
  });

  it('change to another remix after the part that plays', async () => {
    const set = await studio(all);
    choose(set, true, carols);
    await set.start();
    choose(set, true, metal);
    await settle();
    const { live, next } = set.session.view();
    expect([live!.track.id, next!.track.id]).toEqual(['130', '140']);
  });

  it('leave the live song alone when they take turns', async () => {
    const set = await studio(all, { wish: { moods: [ONE], leftOut: [] } });
    await set.start();
    choose(set, true);
    await settle();
    const { live, next } = set.session.view();
    expect([live!.track.id, next!.track.id]).toEqual(['100', '130']);
  });

  it('do not mind the moods and playlists that were picked for the other', async () => {
    const wish = { moods: [ONE], leftOut: [special.id, carols.id] };
    const set = await studio(all, { wish });
    choose(set, true);
    expect(set.session.view()).toMatchObject({ canStart: true, songs: 5, wish });
    choose(set, false);
    expect(set.listed()).toEqual(['100']);
  });

  it('keep the choice when the section goes, and play all remixes when the chosen one goes', async () => {
    const set = await studio(all);
    set.session.setWish(toggledSection(set.session.view().wish));
    choose(set, true, metal);
    await set.refresh(usual, carols, metal);
    expect(set.session.view()).toMatchObject({ songs: 2, section: null });
    await set.refresh(usual, carols);
    expect(set.session.view().wish.remixer).toEqual({ on: true, chosen: [] });
    expect(set.listed()).toEqual(['130', '129', '128']);
  });

  it('remember the genres that are locked in while the remixes come and go', async () => {
    const set = await studio(all);
    const styles = ['house', 'dembow'] as const;
    set.session.setWish({ remixer: { on: true, chosen: [metal.id], styles } });
    expect(set.session.view().wish.remixer).toEqual({ on: true, chosen: [metal.id], styles });
    await set.refresh(usual, carols);
    expect(set.session.view().wish.remixer).toEqual({ on: true, chosen: [], styles });
  });

  it('hand over to the one with songs when the last remix goes', async () => {
    const set = await studio(all);
    choose(set, true);
    await set.start();
    await set.refresh(usual);
    expect(set.session.view().songs).toBe(2);
    await set.wait(300);
    expect(['100', '102']).toContain(set.session.view().live?.track.id);
  });

  it('hand over to one who chooses the songs, and does not play them as they are listed', async () => {
    const mixed = crate('Mixed', ...[90, 150, 91, 149, 92].map((bpm) => at(bpm)));
    const set = await studio([mixed, carols]);
    choose(set, true);
    await set.start();
    await set.refresh(mixed);
    await set.wait(60);
    const coming = set.listed().filter((id) => id !== '130');
    const [slow, fast] = [coming.map(Number).filter((bpm) => bpm < 100), ['149', '150']];
    expect(slow).toHaveLength(3);
    expect(Math.abs(coming.indexOf(fast[0]!) - coming.indexOf(fast[1]!))).toBe(1);
  });

  it('change during a mix, and the song that comes in stays', async () => {
    const set = await studio(all, { wish: { moods: [ONE, TWO], leftOut: [] } });
    await set.start();
    for (let i = 0; i < 400 && set.session.view().phase !== 'TRANSITIONING'; i++)
      await set.wait(0.5);
    expect(set.session.view().phase).toBe('TRANSITIONING');
    choose(set, true, carols);
    await set.wait(200);
    expect(set.reads().slice(0, 4)).toEqual([...set.reads().slice(0, 2), '130', '129']);
    expect(['100', '102']).toContain(set.reads()[1]);
  });

  it('are not both needed: with remixes alone, the Remixer plays, and the Selector says what is missing', async () => {
    const set = await studio([carols, crate('Empty')]);
    expect(set.session.view()).toMatchObject({ canStart: true, songs: 3 });
    choose(set, false);
    const { canStart, message } = set.session.view();
    expect([canStart, message]).toEqual([false, 'There are no songs here yet']);
  });

  it('are remembered', async () => {
    const before = await studio(all);
    choose(before, true, metal);
    const later = await studio(all, before.session.choices);
    expect(later.listed()).toEqual(['140', '141']);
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

describe('a song that does not come', () => {
  const songs = [at(100), at(102), at(104), at(106)];
  const [first, second, third] = ['100', '102', '104'];

  /** The library with one song, or all of them, that the Mac does not send. */
  async function troubled(isLost: (id: string) => boolean) {
    const set = await studio([crate('x', ...songs)]);
    set.read.mockImplementation(async (id) => {
      if (isLost(id)) throw new SourceUnreachable('This file cannot be reached');
      return { audio: new ArrayBuffer(4), analysis: analyses.get(id)! };
    });
    const isNext = (id: string) => set.session.view().next?.track.id === id;
    return { ...set, isNext };
  }

  it('is skipped after three tries when the Mac answers all the same', async () => {
    const { session, reads, isNext, wait, start } = await troubled((id) => id === second);
    await start();
    expect(session.view().message).toBe('Lost the connection');
    await wait(12);
    expect(reads()).toEqual([first, second, second, second, third]);
    expect(session.view().message).toBeNull();
    expect(isNext(third!)).toBe(true);
    expect(session.view().problems.get(second!)).toBe('This file cannot be reached');
  });

  it('does not keep a set from starting', async () => {
    const { session, reads, wait, start } = await troubled((id) => id === first);
    await start();
    expect(session.view().phase).toBe('ANALYZING');
    await wait(12);
    expect(session.view()).toMatchObject({ phase: 'CRUISING', live: { track: { id: second } } });
    expect(reads().slice(0, 4)).toEqual([first, first, first, second]);
  });

  it('is skipped after a tap as well, and tried again after another one', async () => {
    const { session, reads, isNext, wait, start } = await troubled((id) => id === third);
    await start();
    session.queueNext(songs[2]!);
    await wait(12);
    expect(isNext(second!)).toBe(true);
    const tries = () => reads().filter((id) => id === third).length;
    expect(tries()).toBe(3);
    session.queueNext(songs[2]!);
    await wait(12);
    expect(tries()).toBe(6);
  });

  it('gets three new tries after it came once', async () => {
    let isLost = true;
    const { session, reads, isNext, wait, start } = await troubled((id) => id === second && isLost);
    const tries = () => reads().filter((id) => id === second).length;
    await start();
    await wait(6);
    isLost = false;
    await wait(5);
    expect(tries()).toBe(3);
    expect(isNext(second!)).toBe(true);

    isLost = true;
    session.queueNext(songs[2]!); // takes its place
    session.queueNext(songs[1]!);
    await wait(1);
    session.mixNext();
    for (let s = 0; s < 60 && tries() < 4; s++) await wait(1);
    expect(tries()).toBe(4);
    expect(session.view().problems.size).toBe(0);
  });

  it('is not to blame while the Mac comes and goes', async () => {
    const { session, list, reads, wait, start } = await troubled((id) => id === second);
    await start();
    await wait(2);
    list.mockRejectedValue(new SourceUnreachable('asleep'));
    await wait(5);
    list.mockResolvedValue([crate('x', ...songs)]);
    await wait(10);
    expect(reads()).toEqual([first, second, second, second, second]);
    expect(session.view().problems.size).toBe(0);
  });

  it('keeps its place while the Mac sleeps, and also when it wakes up between two tries', async () => {
    let isAwake = true;
    const { session, list, listed, isNext, wait, start } = await troubled(() => !isAwake);
    await start();
    session.queueNext(songs[2]!);
    session.queueNext(songs[1]!);
    const planned = listed();
    isAwake = false;
    list.mockRejectedValue(new SourceUnreachable('asleep'));
    session.mixNext();
    await wait(60);
    expect(session.view()).toMatchObject({ message: 'Lost the connection', next: null });
    expect(listed().slice(0, 3)).toEqual(planned.slice(1));
    list.mockResolvedValue([crate('x', ...songs)]);
    await wait(5);
    isAwake = true;
    await wait(5);
    expect(isNext(second!)).toBe(true);
    expect(session.view().problems.size).toBe(0);
  });
});

describe('a wish while the Mac is away', () => {
  const crates = [
    crate('x', at(120), at(121), at(122), at(123)),
    crate('y', at(124), at(125), at(126)),
  ];
  const lost = async () => {
    throw new SourceUnreachable('asleep');
  };
  const isFrom = (index: number, id: string) =>
    crates[index]!.tracks.some((song) => song.id === id);

  async function away() {
    const set = await studio(crates);
    await set.start();
    const { session, list, read } = set;
    const { live, next } = session.view();
    expect(next).toMatchObject({ ready: true });
    const answer = read.getMockImplementation()!;
    list.mockImplementation(lost);
    read.mockImplementation(lost);
    // The page knows it before the next listing would.
    session.lose();
    const wakeUp = async () => {
      read.mockImplementation(answer);
      await set.refresh(...crates);
    };
    const tapped = crates[0]!.tracks.find(
      ({ id }) => ![live!.track.id, next!.track.id].includes(id),
    )!;
    return { ...set, next: next!, tapped, wakeUp };
  }

  it('keeps the song that is ready, and puts the tapped one in its place once the Mac is back', async () => {
    const { session, next, tapped, wakeUp } = await away();
    session.queueNext(tapped);
    await settle();
    expect(session.view().next).toEqual(next);
    expect(session.view().tracks[2]!.id).toBe(tapped.id);
    await wakeUp();
    expect(session.view().next).toMatchObject({ track: { id: tapped.id }, ready: true });
  });

  it('replaces a song that does not fit it any more once the Mac is back', async () => {
    const { session, next, wakeUp } = await away();
    const [stays, goes] = isFrom(0, next.track.id) ? [1, 0] : [0, 1];
    session.setWish({ leftOut: [crates[goes]!.id] });
    await settle();
    expect(session.view().next).toEqual(next);
    await wakeUp();
    expect(isFrom(stays, session.view().next!.track.id)).toBe(true);
  });

  it('counts for the first song after a silence, also when an older one is still on its way', async () => {
    const { session, read, reads, wait, wakeUp } = await away();
    await wait(400);
    expect(session.view()).toMatchObject({ phase: 'ANALYZING', live: null });
    let arrive = () => {};
    read.mockImplementation(async (id) => {
      await new Promise<void>((resolve) => (arrive = resolve));
      return { audio: new ArrayBuffer(4), analysis: analyses.get(id)! };
    });
    await wait(6);
    const [stays, goes] = isFrom(0, reads().at(-1)!) ? [1, 0] : [0, 1];
    session.setWish({ leftOut: [crates[goes]!.id] });
    arrive();
    await wakeUp();
    await wait(6);
    expect(isFrom(stays, session.view().live!.track.id)).toBe(true);
  });

  it('does not end the set when nothing fits it', async () => {
    const { session, wait, wakeUp } = await away();
    session.setWish({ leftOut: crates.map(({ id }) => id) });
    await wait(400);
    expect(session.view().phase).toBe('ANALYZING');
    await wakeUp();
    await wait(6);
    expect(session.view().phase).toBe('CRUISING');
  });
});

describe('a set that turns at once', () => {
  const crates = [
    crate('x', at(120), at(121), at(122, inMood(ONE)), at(123, inMood(ONE)), at(124)),
  ];
  const turning: SessionOptions = { turnsAtOnce: true };
  const play = async () => {
    const set = await studio(crates, turning);
    await set.start();
    await set.wait(20);
    return set;
  };
  const live = ({ session }: Awaited<ReturnType<typeof play>>) => session.view().live!.track;

  it('mixes into a song of the new mood within seconds, and then takes its time again', async () => {
    const set = await play();
    set.session.setWish({ moods: [ONE] });
    await set.wait(30);
    const first = live(set);
    expect(first.title).toContain(ONE);
    await set.wait(15);
    expect(live(set)).toEqual(first);
  });

  it('leaves the live song alone when it fits already, and when the last mood is let go', async () => {
    const set = await play();
    set.session.setWish({ moods: [ONE] });
    await set.wait(30);
    const first = live(set);
    set.session.setWish({ moods: [ONE, TWO] });
    set.session.setWish({ moods: [] });
    await set.wait(15);
    expect(live(set)).toEqual(first);
  });

  it('does not hurry a song away that was tapped', async () => {
    const set = await play();
    set.session.queueNext(crates[0]!.tracks[4]!);
    set.session.setWish({ moods: [ONE] });
    await set.wait(5);
    set.session.mixNext();
    await set.wait(30);
    expect(live(set).id).toBe('124');
    await set.wait(25);
    expect(live(set).id).toBe('124');
  });

  it('lets a tapped song come first when the mood is chosen while it is mixed in', async () => {
    const set = await play();
    set.session.queueNext(crates[0]!.tracks[4]!);
    await set.wait(5);
    set.session.mixNext();
    await set.wait(1);
    set.session.setWish({ moods: [ONE] });
    await set.wait(30);
    expect(live(set).id).toBe('124');
    await set.wait(25);
    expect(live(set).id).toBe('124');
    expect(set.session.view().next!.track.title).toContain(ONE);
  });

  it('turns away from a tapped song when the mood is chosen while it plays', async () => {
    const set = await play();
    set.session.queueNext(crates[0]!.tracks[4]!);
    await set.wait(5);
    set.session.mixNext();
    await set.wait(30);
    expect(live(set).id).toBe('124');
    set.session.setWish({ moods: [ONE] });
    await set.wait(30);
    expect(live(set).title).toContain(ONE);
  });

  it('mixes nothing when the mood is let go before Build is', async () => {
    const set = await play();
    const before = live(set);
    set.session.holdBuild(true);
    await set.wait(1);
    set.session.setWish({ moods: [ONE] });
    await set.wait(2);
    set.session.setWish({ moods: [] });
    await set.wait(1);
    set.session.holdBuild(false);
    await set.wait(30);
    expect(live(set)).toEqual(before);
  });

  it('is not what the studio does: there the live song plays on', async () => {
    const set = await studio(crates);
    await set.start();
    await set.wait(20);
    const before = live(set);
    set.session.setWish({ moods: [ONE] });
    await set.wait(30);
    expect(live(set)).toEqual(before);
    expect(set.session.view().next!.track.title).toContain(ONE);
  });

  it('does not rush through the other songs when none of the mood will play', async () => {
    const set = await studio(crates, turning);
    set.read.mockImplementation(async (id: string) => {
      const audio = new ArrayBuffer(4);
      if (id === '122' || id === '123') set.mixer.brokenFiles.add(audio);
      return { audio, analysis: analyses.get(id)! };
    });
    await set.start();
    await set.wait(20);
    const before = live(set);
    set.session.setWish({ moods: [ONE] });
    await set.wait(30);
    expect(live(set)).toEqual(before);
  });
});

it('makes do with songs that are not left out, when the mood has only broken ones', async () => {
  const broken = at(100, inMood(ONE));
  const fine = [at(102, inMood(TWO)), at(104, inMood(TWO))];
  const carols = [101, 101.5, 102.5, 103].map((bpm) => at(bpm));
  const set = await studio([crate('x', broken, ...fine), crate('christmas', ...carols)]);
  set.read.mockImplementation(async (id) => {
    if (id === broken.id) throw new Error('This file will not play');
    return { audio: new ArrayBuffer(4), analysis: analyses.get(id)! };
  });
  set.session.setWish({ leftOut: ['christmas'], moods: [TWO!] });
  await set.start();
  set.session.setWish({ moods: [ONE!] });
  await set.wait(600);
  expect(set.reads().length).toBeGreaterThan(5);
  expect(set.reads()).not.toEqual(expect.arrayContaining([expect.stringMatching(/10[13]|\.5/)]));
});

it('gives a song that was skipped another chance when it is tapped after the set has ended', async () => {
  const song = at(100);
  const { session, read, wait, start } = await studio([crate('x', song)]);
  read.mockRejectedValue(new SourceUnreachable('This file cannot be reached'));
  await start();
  await wait(12);
  expect(session.view()).toMatchObject({ phase: 'IDLE', canStart: false });
  session.queueNext(song);
  expect(session.view().canStart).toBe(true);
});

describe('the list', () => {
  const songs = Array.from({ length: 80 }, (_, i) => at(100 + i / 10));

  it('is the live song, the next one and the plan, and at most fifty', async () => {
    const { session, reads, listed, wait, start } = await studio([crate('x', ...songs)]);
    const before = listed();
    await start();
    expect(listed().slice(0, before.length)).toEqual(before);
    expect(listed().slice(0, 2)).toEqual(reads());
    const { live, next } = session.view();
    expect(listed().slice(0, 2)).toEqual([live?.track.id, next?.track.id]);
    expect(listed().length).toBeLessThanOrEqual(50);
    const planned = listed();
    session.mixNext();
    await wait(60);
    expect(listed().slice(0, 5)).toEqual(planned.slice(1, 6));
  });

  it('is the same object until something changes, like the moods and the crates', async () => {
    const { session, refresh, wait, start } = await studio([crate('x', ...songs)]);
    await start();
    const before = session.view();
    await wait(5);
    await refresh(crate('x', ...songs));
    const after = session.view();
    for (const part of ['tracks', 'moods', 'crates', 'wish'] as const)
      expect(after[part]).toBe(before[part]);
  });

  it('stays while new songs, profiles and playlists arrive', async () => {
    const early = songs.map((song, i) => (i % 2 ? unknown(song) : song));
    const { session, mixer, reads, listed, refresh, wait, start } = await studio([
      crate('x', ...early),
    ]);
    await start();
    const before = listed();
    await refresh(crate('y', at(99)), crate('x', at(98), ...songs));
    expect(listed()).toEqual(before);
    expect(session.view().songs).toBe(82);
    await wait(5);
    expect(reads()).toHaveLength(2);
    expect(mixer.peakLoaded).toBe(2);
  });

  it('loses a song that was deleted, and one whose playlist is left out', async () => {
    const [first, second] = [songs.slice(0, 10), songs.slice(10, 20)];
    const { session, listed, refresh, start } = await studio([
      crate('x', ...first),
      crate('y', ...second),
    ]);
    await start();
    const gone = listed().at(4)!;
    const isLeft = ({ id }: Track) => id !== gone;
    await refresh(crate('x', ...first.filter(isLeft)), crate('y', ...second.filter(isLeft)));
    expect(listed()).not.toContain(gone);
    expect(listed()).toHaveLength(19);
    const { live } = session.view();
    session.setWish({ leftOut: ['x', 'z'] });
    await settle();
    const [playing, ...others] = listed();
    expect(playing).toBe(live?.track.id);
    expect(others.every((id) => second.some((song) => song.id === id))).toBe(true);
  });
});

it('plays what the Mac found out about a song on the spot into its choice', async () => {
  const songs = [at(100, inMood(ONE)), at(101, inMood(ONE))].map(unknown);
  const { session, start } = await studio([crate('x', ...songs)]);
  expect(session.view().moods.get(ONE)).toBe(0);
  await start();
  expect(session.view().moods.get(ONE)).toBe(2);
});
