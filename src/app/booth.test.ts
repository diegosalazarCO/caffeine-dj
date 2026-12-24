import { describe, expect, it, vi } from 'vitest';
import { steadyTrack } from '../core/fake-tracks.ts';
import { fakePack } from '../core/jam/fake-pack.ts';
import { openingOf } from '../core/jam/hand.ts';
import { PAD_LAYERS, STYLES } from '../core/jam/loops.ts';
import { MOST_DECODED_BYTES } from '../core/jam/ports.ts';
import { frameOf } from '../core/jam/score.ts';
import { seededRandom } from '../core/lib/random.ts';
import { SoundNotStarted, SourceUnreachable, type Crate, type TrackFile } from '../core/ports.ts';
import { REMIX_PREFIX } from '../core/wish.ts';
import { HeldSource } from './booth.ts';
import {
  fakeStudio,
  listenTo,
  settle,
  TWO_BEATS_S,
  type FakeStudio,
  type FakeStudioOptions,
} from './fake-studio.ts';
import { LOADING, LOST, NO_SOUND, WRONG_SONGS } from './view.ts';

/** The Remixer plays. */
async function playing(options?: FakeStudioOptions, seconds = 30): Promise<FakeStudio> {
  const studio = await fakeStudio(options);
  await studio.start();
  await studio.until(() => studio.shown.view.phase === 'CRUISING');
  await studio.wait(seconds);
  return studio;
}
/** The Selector plays. */
async function playingSongs(options?: FakeStudioOptions, seconds = 20): Promise<FakeStudio> {
  const studio = await fakeStudio({ remixes: false, ...options });
  await studio.start();
  await studio.wait(seconds);
  expect(studio.heard().songs).not.toHaveLength(0);
  return studio;
}
const layersOf = ({ heard }: FakeStudio) => Object.keys(heard().loops);
/** The latest score says where the beats are. */
const beatS = ({ player }: FakeStudio, beat: number) =>
  frameOf(player.scores.at(-1)!.tempo, beat) / 48_000;
/** For so many seconds, with no other rest than the DJ makes at the end of a phrase, and without a song. */
async function bandGoesOn(studio: FakeStudio, seconds: number) {
  const { found, look } = listenTo(studio);
  await studio.wait(seconds, look);
  expect(found).toMatchObject({ silences: [], songs: 0, takeovers: 0 });
}
const buildsOf = ({ mixer }: FakeStudio) =>
  mixer.commands.filter(({ type }) => type === 'startBuild' || type === 'endBuild');
const remixesOf = (count: number): Crate => ({
  id: 'r',
  name: `${REMIX_PREFIX}Rock`,
  keepOrder: false,
  tracks: Array.from({ length: count }, (_, i) => ({
    id: `remix-${i}`,
    title: `Folded Harbour ${i}`,
    profile: steadyTrack(120, { bars: 60 }),
  })),
});

describe('the songs that wait for the loops to go', () => {
  const FILE: TrackFile = { audio: new ArrayBuffer(4), analysis: steadyTrack(120, { bars: 40 }) };
  function heldSource() {
    const read = vi.fn(async (_id: string) => FILE);
    const crates = vi.fn(async () => []);
    const held = new HeldSource({ read, crates });
    const outcomes: string[] = [];
    const ask = (id: string) =>
      held.read(id).then(
        () => outcomes.push(`${id} came`),
        (error) => outcomes.push(`${id}: ${error.constructor.name}`),
      );
    return { held, read, crates, ask, outcomes };
  }

  it('go straight through while nobody holds them', () => {
    const { held, read, crates } = heldSource();
    expect(held.read('a')).toBe(read.mock.results[0]!.value);
    expect(held.crates()).toBe(crates.mock.results[0]!.value);
    expect(held.isWaiting).toBe(false);
  });

  it('come one at a time, and the others when they are let go', async () => {
    const { held, read, ask, outcomes } = heldSource();
    held.hold(1);
    void ask('a');
    void ask('b');
    await settle();
    expect(outcomes).toEqual(['a came']);
    expect(held.isWaiting).toBe(true);
    held.release();
    await settle();
    expect(outcomes).toEqual(['a came', 'b came']);
    expect(read).toHaveBeenCalledTimes(2);
    expect(held.isWaiting).toBe(false);
  });

  it('are given up for the latest one, which can be asked for again', async () => {
    const { held, read, ask, outcomes } = heldSource();
    held.hold(0);
    void ask('a');
    void ask('b');
    await settle();
    expect(outcomes).toEqual([`a: ${SourceUnreachable.name}`]);
    held.release();
    await settle();
    expect(outcomes).toEqual([`a: ${SourceUnreachable.name}`, 'b came']);
    expect(read.mock.calls).toEqual([['b']]);
  });

  it('count only from the moment they are held', async () => {
    const { held, ask, outcomes } = heldSource();
    await ask('a');
    await ask('b');
    held.hold(1);
    void ask('c');
    void ask('d');
    await settle();
    // Another one for the one that did not play.
    held.hold(1);
    await settle();
    void ask('e');
    await settle();
    expect(outcomes).toEqual(['a came', 'b came', 'c came', 'd came']);
  });
});

describe('an evening of the live Remixer', () => {
  it('waits for a tap with its pads, and begins as soon as the first phrase is decoded', async () => {
    const studio = await fakeStudio();
    const { booth, shown, mixer, player, session } = studio;
    expect(shown.view).toMatchObject({
      ...{ phase: 'IDLE', canStart: true, canMixNext: false, message: null, live: null },
      ...{ tracks: [], section: null, wish: { remixer: { on: true, chosen: [] } } },
      jam: { hand: [], guest: null },
    });
    // The files come before the tap, but no memory is taken.
    await studio.wait(5);
    expect(studio.loops.reads.length).toBeGreaterThan(5);
    expect(player.peakBytes).toBe(0);
    booth.start();
    expect(mixer.resumes).toBe(1);
    expect(shown.view).toMatchObject({ phase: 'ANALYZING', message: LOADING, canStart: false });
    const tookS = await studio.until(() => studio.shown.view.live !== null);
    expect(tookS).toBeLessThan(1);
    await studio.wait(1);
    expect(shown.view).toMatchObject({ phase: 'CRUISING', canStart: false });
    expect(shown.view.live!.track.id).toBe('jam-0');
    expect(layersOf(studio)).toEqual(expect.arrayContaining(['shakers', 'band']));
    expect(session.view().phase).toBe('IDLE');
    expect(mixer.loaded.size).toBe(0);
  });

  it('begins with the style that was picked, until it is taken back', async () => {
    for (const style of ['cumbia', 'metal'] as const) {
      const studio = await fakeStudio();
      studio.booth.goTo(style);
      const placeOf = () => studio.shown.view.jam!.places.find((place) => place.style === style)!;
      expect(placeOf().state).toBe('coming');
      studio.booth.goTo(style);
      expect(placeOf().state).toBe('away');
      studio.booth.goTo(style);
      await studio.start();
      await studio.until(() => studio.shown.view.live !== null);
      expect(placeOf().state).toBe('here');
    }
  });

  it('is another one each time, and is written down phrase by phrase', async () => {
    const { book, wait } = await playing({}, 1);
    expect(book).toHaveLength(1);
    const [{ sounds, route, seed }] = book as [(typeof book)[number]];
    expect(route).toHaveLength(1);
    await wait(60);
    expect(book).toHaveLength(1);
    expect(book[0]!.seed).toBe(seed);
    expect(book[0]!.sounds.length).toBeGreaterThan(sounds.length);
    expect((await playing({ seed: 2 }, 1)).book[0]!.seed).not.toBe(seed);
  });

  it('is not silent and not busy with the screen when the phone sleeps for an hour', async () => {
    const studio = await playing();
    const { mixer, booth, player, shown } = studio;
    mixer.timeS += 3600;
    // The band has played on.
    expect(layersOf(studio).length).toBeGreaterThan(0);
    booth.tick();
    await settle();
    expect(studio.shown.view.phase).not.toBe('IDLE');
    await bandGoesOn(studio, 60);
    const { longestWaitS } = shown.view.jam!.report;
    expect(longestWaitS).toBeGreaterThanOrEqual(3600);
    expect(longestWaitS).toBeLessThan(3601);
    expect(player.peakBytes).toBeLessThanOrEqual(MOST_DECODED_BYTES);
  });
});

describe('the wish that is shown', () => {
  it('is the same object until something changes, so that nobody draws it again', async () => {
    const studio = await playing({}, 1);
    const { booth, shown } = studio;
    const { wish } = shown.view;
    await studio.wait(2);
    expect(shown.view.wish).toBe(wish);
    expect(booth.choices.wish).toBe(wish);
    await studio.choose(false);
    expect(shown.view.wish).toEqual({ ...wish, remixer: { on: false, chosen: [] } });
    booth.setWish({ leftOut: ['song-1'] });
    expect(shown.view.wish.leftOut).toEqual(['song-1']);
  });
});

describe('an evening that cannot begin', () => {
  it('says so when the loops will not play, and tries again after another tap', async () => {
    const studio = await fakeStudio({ isSlow: true });
    const { loops, shown, player } = studio;
    for (const id of fakePack().loops.keys()) loops.missing.add(id);
    await studio.start();
    loops.isSlow = false;
    loops.deliver();
    await studio.until(() => shown.view.phase === 'IDLE', 5);
    expect(shown.view).toMatchObject({ canStart: true, message: WRONG_SONGS });
    expect(shown.view.jam).not.toBeNull();
    expect(player.scores).toHaveLength(0);
    loops.missing.clear();
    await studio.start();
    expect(shown.view).toMatchObject({ phase: 'ANALYZING', message: LOADING });
    await studio.until(() => layersOf(studio).length > 0, 5);
  });

  it('says so when the sound itself does not work', async () => {
    const studio = await fakeStudio();
    const { shown, player } = studio;
    const load = vi.spyOn(player, 'load').mockRejectedValue(new SoundNotStarted('no worklets'));
    await studio.start();
    await studio.wait(1);
    expect(shown.view).toMatchObject({ phase: 'IDLE', canStart: true, message: NO_SOUND });
    load.mockRestore();
    await studio.start();
    await studio.until(() => layersOf(studio).length > 0, 5);
  });

  it('is called off for the other DJ, who begins instead', async () => {
    const studio = await fakeStudio({ isSlow: true });
    await studio.start();
    await studio.wait(1);
    await studio.choose(false);
    await studio.until(() => studio.heard().songs.length > 0, 2);
    await studio.wait(5);
    expect(studio.player.scores).toHaveLength(0);
    expect(studio.mixer.loaded.size).toBe(2);
  });
});

describe('what moves with the sound', () => {
  it('hears both styles in the one mix there is', async () => {
    const studio = await playing();
    const { booth, mixer, shown } = studio;
    mixer.sound.A = new Float32Array([1, 2]);
    mixer.speakerLagS = 0.1;
    expect(booth.hear()).toEqual({
      ...{ live: { id: 'jam-0', powers: mixer.sound.A }, next: null, lagS: 0.1 },
    });
    await studio.until(() => shown.view.phase === 'TRANSITIONING', 200);
    const { live, next } = booth.hear();
    expect([live!.id, next!.id]).toEqual(['jam-0', 'jam-1']);
    expect(shown.view.mix!.share).toBeLessThan(0.1);
    expect(shown.view.live!.track.id).toBe('jam-0');
  });

  it('lets the pad go home on a quarter of a beat', async () => {
    const studio = await playing();
    const { booth, mixer } = studio;
    booth.releasePad();
    const leadS = mixer.neutralAtS! - mixer.timeS;
    const quarterS = (beatS(studio, 1) - beatS(studio, 0)) / 4;
    expect(leadS).toBeGreaterThanOrEqual(0.1 - 1e-9);
    expect(leadS).toBeLessThan(0.1 + quarterS);
    const quarters = (mixer.neutralAtS! - beatS(studio, 0)) / quarterS;
    expect(quarters).toBeCloseTo(Math.round(quarters), 6);
  });
});

describe('a pause', () => {
  it('while the first loops come, waits with the first beat until it is over', async () => {
    const studio = await fakeStudio({ isSlow: true });
    const { booth, loops, shown, player, mixer } = studio;
    await studio.start();
    await studio.wait(1);
    await booth.setPaused(true);
    expect(shown.view).toMatchObject({ phase: 'ANALYZING', paused: true });
    loops.isSlow = false;
    for (let i = 0; i < 20; i++) {
      loops.deliver();
      await studio.wait(1);
    }
    expect(player.scores).toHaveLength(0);
    await booth.setPaused(false);
    const pausedAtS = mixer.timeS;
    await studio.until(() => layersOf(studio).length > 0);
    expect(frameOf(player.scores[0]!.tempo, 0) / 48_000).toBeGreaterThan(pausedAtS);
  });

  it('holds back a change of DJ, and nothing starts by itself', async () => {
    const studio = await playing();
    const { booth, session, shown, mixer } = studio;
    await booth.setPaused(true);
    const { resumes } = mixer;
    await studio.choose(false);
    await studio.wait(10);
    expect(mixer.resumes).toBe(resumes);
    expect(shown.view).toMatchObject({ paused: true, jam: null });
    expect(session.view().phase).toBe('IDLE');
    await booth.setPaused(false);
    await studio.until(() => studio.heard().songs.length === 1);
    await studio.until(() => layersOf(studio).length === 0);
  });

  it('and then the other DJ, before anything was heard, ends it all', async () => {
    const studio = await fakeStudio({ isSlow: true });
    const { booth, shown, mixer, player } = studio;
    await studio.start();
    await booth.setPaused(true);
    const { resumes } = mixer;
    await studio.choose(false);
    expect(mixer.resumes).toBe(resumes);
    expect(shown.view).toMatchObject({ phase: 'IDLE', canStart: true, jam: null });
    await studio.start();
    expect(mixer.isPaused).toBe(false);
    await studio.until(() => studio.heard().songs.length === 1);
    expect(player.report.bytes).toBe(0);
  });
});

describe('a Mac that goes away', () => {
  it('leaves the band playing with what the phone holds, and is asked again', async () => {
    const studio = await playing();
    const { booth, shown, loops } = studio;
    studio.setAwake(false);
    booth.lose();
    expect(shown.view.offline).toBe(true);
    const reads = loops.reads.length;
    await bandGoesOn(studio, 240);
    const tries = loops.reads.length - reads;
    expect(tries).toBeGreaterThan(20);
    expect(tries).toBeLessThan(60);
    studio.setAwake(true);
    await studio.wait(6);
    // The songs are asked for by the one who watches the Mac.
    await booth.refresh();
    expect(shown.view.offline).toBe(false);
  });

  it('before the first loop has come says so, and the evening begins when it is back', async () => {
    const studio = await fakeStudio({ isSlow: true });
    const { shown, loops, player } = studio;
    studio.setAwake(false);
    loops.isSlow = false;
    loops.deliver();
    await studio.start();
    await studio.wait(20);
    expect(player.scores).toHaveLength(0);
    expect(shown.view).toMatchObject({ phase: 'ANALYZING', offline: true, message: LOST });
    studio.setAwake(true);
    expect(await studio.until(() => layersOf(studio).length > 0)).toBeLessThan(7);
  });

  it('before the loops are known keeps the choice, and finds them when it is back', async () => {
    const studio = await fakeStudio({ isAwake: false });
    const { shown, booth } = studio;
    expect(shown.view).toMatchObject({ jam: null, offline: true, canStart: false });
    expect(shown.view.wish.remixer).toEqual({ on: true, chosen: [] });
    expect(studio.booth.choices.wish!.remixer).toEqual({ on: true, chosen: [] });
    studio.setAwake(true);
    // The clock of the sound stands still, so whoever shows the page asks again.
    await booth.refresh();
    await settle();
    expect(shown.view).toMatchObject({ offline: false, canStart: true });
    expect(shown.view.jam).not.toBeNull();
    await studio.start();
    await studio.until(() => layersOf(studio).length > 0);
  });

  it('for the loops alone says so too, or nobody would ask again', async () => {
    const studio = await fakeStudio({ isAwake: false });
    const { shown, mac, loops, booth } = studio;
    mac.isAwake = true;
    await booth.refresh();
    await settle();
    expect(shown.view).toMatchObject({ offline: true, canStart: false, message: LOST });
    loops.isAwake = true;
    await booth.refresh();
    await settle();
    expect(shown.view).toMatchObject({ offline: false, canStart: true, message: null });
  });

  it('while the other DJ is on the way, changes nothing until it is back', async () => {
    const studio = await playing();
    const { shown } = studio;
    studio.setAwake(false);
    await studio.choose(false);
    await bandGoesOn(studio, 60);
    expect(shown.view).toMatchObject({ offline: true, message: LOST });
    studio.setAwake(true);
    await studio.until(() => studio.heard().songs.length === 1, 20);
    await studio.wait(5);
    expect(layersOf(studio)).toEqual([]);
  });
});

describe('loops that the Mac has only later', () => {
  it('are there for the next start, and the choice stays', async () => {
    const studio = await fakeStudio({ pack: null, recordings: remixesOf(4) });
    const { booth, loops, shown } = studio;
    await studio.choose(true);
    expect(shown.view).toMatchObject({ jam: null, canStart: true, songs: 4 });
    loops.shelf = fakePack();
    await booth.refresh();
    await settle();
    expect(shown.view.wish.remixer).toEqual({ on: true, chosen: [] });
    expect(shown.view.jam).not.toBeNull();
    await studio.start();
    await studio.until(() => layersOf(studio).length > 0);
    expect(studio.heard().songs).toEqual([]);
  });

  it('do not break off a recorded remix, but the next change of DJ finds them', async () => {
    const studio = await fakeStudio({ pack: null, recordings: remixesOf(4) });
    const { booth, loops, shown } = studio;
    await studio.choose(true);
    await studio.start();
    await studio.wait(10);
    loops.shelf = fakePack();
    await booth.refresh();
    await studio.wait(30, () => expect(studio.heard().songs.length).toBeGreaterThan(0));
    expect(shown.view.jam).toBeNull();
    await studio.choose(false);
    await studio.wait(2);
    await studio.choose(true);
    expect(shown.view.jam).not.toBeNull();
    await studio.until(() => layersOf(studio).length > 0);
  });

  it('can be other ones, and what plays is not broken off for them', async () => {
    const studio = await playing();
    const { booth, loops, player } = studio;
    loops.shelf = fakePack(2);
    await booth.refresh();
    await bandGoesOn(studio, 30);
    const { sound } = player.scores.at(-1)!.clips[0]!;
    expect(fakePack().loops.has(sound) || fakePack().effects.has(sound)).toBe(true);
    // The same ones again are no news.
    loops.shelf = fakePack();
    await booth.refresh();
    await studio.wait(5);
    expect(studio.shown.view.phase).not.toBe('IDLE');
  });
});

describe('loops that are gone from the Mac', () => {
  it('play on, and then the songs come one after the other', async () => {
    for (const seconds of [0, 20]) {
      const studio = await playing({}, seconds);
      const { booth, loops, mixer, shown } = studio;
      loops.shelf = null;
      await booth.refresh();
      await bandGoesOn(studio, 10);
      await studio.choose(false);
      await studio.until(() => studio.heard().songs.length > 0, 20);
      const { found, look } = listenTo(studio);
      await studio.wait(300, look, 0.5);
      expect(found).toMatchObject({ silences: [], loops: 0 });
      expect(shown.view).toMatchObject({
        jam: null,
        phase: expect.not.stringMatching('ANALYZING'),
      });
      expect(shown.view.message ?? '').not.toMatch(/Loading|Lost/);
      expect(mixer.loaded.size).toBe(2);
    }
  });

  it('while the first ones come, do not hold back the songs either', async () => {
    const studio = await fakeStudio({ isSlow: true });
    await studio.start();
    await studio.wait(1);
    studio.loops.shelf = null;
    await studio.booth.refresh();
    await studio.choose(false);
    await studio.wait(20);
    expect(studio.mixer.loaded.size).toBe(2);
  });
});

describe('Build', () => {
  it('starts on the next beat, and ends on the next bar line when it is let go', async () => {
    const studio = await playing();
    const { booth, mixer } = studio;
    booth.holdBuild(true);
    const [start] = buildsOf(studio);
    if (start?.type !== 'startBuild') throw new Error('no roll');
    const { startS, endS, beatTimesS } = start.build;
    expect(startS - mixer.timeS).toBeGreaterThanOrEqual(0.05);
    expect(startS - mixer.timeS).toBeLessThan(0.05 + beatTimesS[1]! - beatTimesS[0]!);
    expect(beatTimesS).toHaveLength(17);
    const beats = Array.from({ length: 400 }, (_, beat) => beatS(studio, beat));
    const startBeat = beats.findIndex((atS) => Math.abs(atS - startS) < 1e-6);
    const endBeat = beats.findIndex((atS) => Math.abs(atS - endS) < 1e-6);
    expect(startBeat).toBeGreaterThan(0);
    expect(endBeat % 4).toBe(0);
    expect(endBeat - startBeat).toBeGreaterThanOrEqual(16);
    expect(endBeat - startBeat).toBeLessThan(20);
    await studio.wait(1);
    booth.holdBuild(false);
    const end = buildsOf(studio).at(-1)!;
    if (end.type !== 'endBuild') throw new Error('it does not end');
    const line = beats.findIndex((atS) => Math.abs(atS - end.atS) < 1e-6);
    expect(line % 4).toBe(0);
    expect(end.atS).toBeGreaterThan(mixer.timeS);
    expect(end.atS - mixer.timeS).toBeLessThan(5 * (beatTimesS[1]! - beatTimesS[0]!));
  });

  it('ends where the DJ changes the tempo', async () => {
    let changes = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const studio = await playing({ seed }, 1);
      const { booth, player, mixer } = studio;
      const changeS = () =>
        player.scores
          .at(-1)!
          .tempo.map(({ frame }) => frame / 48_000)
          .find((atS) => atS > mixer.timeS + 0.1 && atS < mixer.timeS + 7) ?? null;
      await studio.until(() => changeS() !== null, 900).catch(() => {});
      const endS = changeS();
      if (endS === null) continue;
      changes++;
      booth.holdBuild(true);
      const [build] = buildsOf(studio);
      if (build?.type !== 'startBuild') throw new Error('no roll');
      expect(build.build.endS).toBeCloseTo(endS, 6);
      await bandGoesOn(studio, 20);
      // It was let go by itself, so another one can begin in the new tempo.
      booth.holdBuild(false);
      booth.holdBuild(true);
      const next = buildsOf(studio).at(-1)!;
      if (next.type !== 'startBuild') throw new Error('no second roll');
      const [before, after] = [build, next].map(
        ({ build: { beatTimesS } }) => beatTimesS[1]! - beatTimesS[0]!,
      );
      expect(after! / before!).toSatisfy((ratio: number) =>
        [3 / 4, 4 / 3].some((each) => Math.abs(ratio - each) < 1e-6),
      );
    }
    expect(changes).toBeGreaterThan(1);
  });

  it('ends where the tempo changes, also when a tap brings that about while it is held', async () => {
    for (const isHeldFirst of [true, false]) {
      const studio = await playing();
      const { booth, player, shown } = studio;
      const { style } = shown.view.jam!.places.find(({ state }) => state === 'here')!;
      const isSlow = ['tropical', 'cumbia', 'reggaeton'].includes(style);
      if (isHeldFirst) booth.holdBuild(true);
      booth.goTo(isSlow ? 'rock' : 'cumbia');
      await studio.wait(0.3);
      if (!isHeldFirst) booth.holdBuild(true);
      await studio.wait(1);
      const change = player.scores.at(-1)!.tempo.at(-1)!;
      const changeS = change.frame / 48_000;
      const [build, ...ends] = buildsOf(studio);
      if (build?.type !== 'startBuild') throw new Error('no roll');
      const endS = ends.reduce(
        (atS, end) => (end.type === 'endBuild' ? Math.min(atS, end.atS) : atS),
        build.build.endS,
      );
      expect(endS).toBeLessThanOrEqual(changeS + 1e-6);
      await bandGoesOn(studio, 20);
    }
  });

  it('that is held while the other DJ takes over ends with the last beat of the first', async () => {
    const studio = await playing();
    await studio.choose(false);
    await studio.wait(0.5);
    studio.booth.holdBuild(true);
    await studio.until(() => studio.heard().songs.length === 1);
    const end = buildsOf(studio).at(-1)!;
    expect(end.type).toBe('endBuild');
  });
});

describe('taps on the pads', () => {
  const padsOf = ({ shown }: FakeStudio) => shown.view.jam!.layers;

  it('take out one layer after the other, and drums come back after 4 bars of nothing', async () => {
    const studio = await playing();
    const { booth } = studio;
    const barS = beatS(studio, 4) - beatS(studio, 0);
    const isSilent = () => layersOf(studio).filter(isPad).length === 0;
    // The DJ goes on with whatever is left, until the listener has taken out all six.
    const isAllMine = () => padsOf(studio).every(({ mine }) => mine);
    for (let tap = 0; tap < 20 && !(isAllMine() && isSilent()); tap++) {
      const sounding = padsOf(studio).find(({ state }) => state === 'in' || state === 'leaving');
      if (sounding) booth.toggle(sounding.layer);
      await studio.wait(1);
    }
    expect(isAllMine() && isSilent()).toBe(true);
    const quietS = await studio.until(() => !isSilent());
    expect(layersOf(studio).filter(isPad)).toEqual(['drums']);
    expect(quietS).toBeLessThanOrEqual(4 * barS);
    expect(quietS).toBeGreaterThan(2 * barS);
  });
  const isPad = (layer: string) => (PAD_LAYERS as readonly string[]).includes(layer);

  it('show a style as loading until its first loops are decoded, and go there then', async () => {
    const studio = await playing();
    const { booth, shown, player } = studio;
    const placeOf = (style: string) =>
      shown.view.jam!.places.find((place) => place.style === style)!.state;
    const [away] = STYLES.filter((style) => placeOf(style) === 'away');
    booth.goTo(away!);
    // Its files are held, but nothing of it is decoded.
    expect(placeOf(away!)).toBe('loading');
    const { length } = player.scores;
    // Without any tick, which would come only after a second on a locked phone.
    for (let i = 0; i < 6; i++) {
      studio.mixer.timeS += 0.05;
      studio.mixer.alarms.ring();
      await settle();
    }
    expect(player.scores.length).toBeGreaterThan(length);
    expect(placeOf(away!)).toBe('coming');
    await studio.until(() => placeOf(away!) === 'here', 30);
    await bandGoesOn(studio, 10);
  });

  it('do nothing while the other DJ plays', async () => {
    const { booth, player, shown, mixer } = await playingSongs();
    const { commands } = mixer;
    const before = commands.length;
    booth.goTo('rock');
    booth.toggle('drums');
    booth.drop();
    booth.guest();
    expect(player.scores).toHaveLength(0);
    expect(commands).toHaveLength(before);
    expect(shown.view.jam).toBeNull();
  });
});

describe('a change of DJ', () => {
  it('to the loops fades the song out, and never has a gap or two kicks', async () => {
    for (const startS of [3, 20, 47.35, 100, 118]) {
      const studio = await playingSongs({}, startS);
      const { found, look } = listenTo(studio);
      await studio.choose(true);
      expect(studio.shown.view).toMatchObject({ canMixNext: false });
      expect(studio.shown.view.jam).not.toBeNull();
      await studio.wait(12, look);
      expect(found, `after ${startS} s`).toMatchObject({ songs: 0 });
      expect(found.loops).toBeGreaterThan(0);
      expect(found.silentS).toBeLessThanOrEqual(TWO_BEATS_S);
      expect(found.bothDrumsS).toBeLessThanOrEqual(0.7);
      expect(found.inMemory).toBeLessThanOrEqual(2);
      expect(studio.mixer.loaded.size).toBe(0);
    }
  });

  it('to the songs waits for the first one, and never has a gap or two kicks', async () => {
    for (const startS of [1, 10, 33.3, 71]) {
      const studio = await playing({}, startS);
      const { found, look } = listenTo(studio);
      await studio.choose(false);
      expect(studio.shown.view).toMatchObject({ jam: null, canStart: false, canMixNext: false });
      await studio.wait(12, look);
      expect(found, `after ${startS} s`).toMatchObject({ songs: 1, loops: 0 });
      expect(found.silentS).toBeLessThanOrEqual(TWO_BEATS_S);
      expect(found.bothDrumsS).toBeLessThanOrEqual(0.7);
      expect(found.inMemory).toBeLessThanOrEqual(2);
      // The second song has come since.
      expect(studio.mixer.loaded.size).toBe(2);
      expect(studio.player.report.bytes).toBe(0);
    }
  });

  it('that is taken back within a second is not heard at all', async () => {
    const songs = await playingSongs();
    const commands = songs.mixer.commands.length;
    const sung = listenTo(songs);
    await songs.choose(true);
    await songs.wait(0.6, sung.look);
    await songs.choose(false);
    await songs.wait(5, sung.look);
    expect(songs.mixer.commands).toHaveLength(commands);
    expect(sung.found).toMatchObject({ silentS: 0, songs: 1 });
    expect(songs.shown.view).toMatchObject({ phase: 'CRUISING', jam: null, message: null });

    const loops = await playing();
    const { scores } = loops.player;
    const before = scores.length;
    await loops.choose(false);
    await loops.wait(0.6);
    await loops.choose(true);
    await loops.wait(0.3);
    expect(loops.session.view().phase).toBe('IDLE');
    expect(scores.length - before).toBeLessThanOrEqual(1);
    await bandGoesOn(loops, 20);
  });

  it('that is taken back too late goes through the loops, as only they are sure to be there', async () => {
    const studio = await playingSongs();
    const { found, look } = listenTo(studio);
    await studio.choose(true);
    await studio.until(() => studio.session.view().phase === 'IDLE', 5);
    studio.setAwake(false);
    await studio.choose(false);
    expect(studio.shown.view).toMatchObject({ phase: 'ANALYZING', canStart: false, jam: null });
    await studio.wait(30, look);
    expect(found).toMatchObject({ silences: [], songs: 0 });
    studio.setAwake(true);
    await studio.wait(15, look);
    expect(found).toMatchObject({ silences: [], songs: 1, loops: 0 });
  });

  it('begins although loops were missing or the sound did not work earlier', async () => {
    const lack = ({ loops, booth }: FakeStudio) => {
      const ids = [...fakePack().loops.keys()].filter((id) => !booth['shelf'].holds(id));
      for (const id of ids.filter((_, i) => i % 4 === 0)) loops.missing.add(id);
    };
    const silence = ({ booth }: FakeStudio) => (booth['shelf'].hasNoSound = true);
    for (const spoil of [lack, silence]) {
      const studio = await playing();
      const shelf = studio.booth['shelf'];
      spoil(studio);
      await studio.wait(120, () => {}, 0.5);
      expect(shelf.brokenCount > 2 || shelf.hasNoSound).toBe(true);
      await studio.choose(false);
      await studio.wait(20);
      const { found, look } = listenTo(studio);
      await studio.choose(true);
      await studio.wait(20, look);
      expect(found, spoil.name).toMatchObject({ silences: [], songs: 0 });
      expect(found.loops).toBeGreaterThan(0);
    }
  });

  it('back and forth within the first song does not cost the next one its first song', async () => {
    const studio = await playing();
    await studio.choose(false);
    await studio.until(() => studio.held.isWaiting, 10);
    await studio.choose(true);
    await studio.until(() => layersOf(studio).length > 0 && !studio.heard().songs.length, 20);
    await studio.wait(20);
    expect(studio.held.isWaiting).toBe(false);
    studio.mac.reads.length = 0;
    await studio.choose(false);
    const look = () => expect(studio.shown.view.offline).toBe(false);
    expect(await studio.until(() => studio.heard().songs.length > 0, 20, look)).toBeLessThan(3);
    expect(studio.mac.reads.length).toBeLessThanOrEqual(2);
  });

  it('begins with the loops it has, although another style is tapped while the song fades', async () => {
    const studio = await playingSongs();
    const { booth, loops, shown } = studio;
    loops.isSlow = true;
    await studio.choose(true);
    // Only the files of the opening come.
    const jam = booth['jam']!;
    const opening = openingOf(fakePack(), jam['state'].next.hand);
    const deliver = () => opening.forEach((id) => loops.deliver(id));
    await studio.until(() => jam.isHeld, 5, deliver);
    const { found, look } = listenTo(studio);
    await studio.until(() => studio.session.view().phase === 'IDLE', 5, look);
    const placeOf = (style: string) =>
      shown.view.jam!.places.find((place) => place.style === style)!.state;
    const far = STYLES.find((style) => style !== jam['state'].next.style)!;
    booth.goTo(far);
    expect(placeOf(far)).toBe('coming');
    await studio.wait(20, look);
    expect(found).toMatchObject({ silences: [], songs: 0 });
    loops.isSlow = false;
    loops.deliver();
    await studio.until(() => placeOf(far) === 'here', 30);
  });

  it('waits for the next song when Build was about to drop into it', async () => {
    for (const heldS of [0.3, 1, 1.7, 2.6]) {
      const studio = await playingSongs();
      const { booth } = studio;
      const { found, look } = listenTo(studio);
      booth.holdBuild(true);
      await studio.wait(heldS, look);
      booth.mixNext();
      await studio.choose(true);
      await studio.wait(25, look);
      expect(found, `after ${heldS} s`).toMatchObject({ silences: [], songs: 0 });
      expect(found.loops).toBeGreaterThan(0);
    }
  });

  it('that is taken back while the first song loads lets the band play on', async () => {
    const studio = await playing();
    studio.mac.songS = 5;
    await studio.choose(false);
    await studio.until(() => studio.session.view().phase === 'ANALYZING', 3);
    await studio.choose(true);
    await bandGoesOn(studio, 20);
    expect(studio.session.view().phase).toBe('IDLE');
    expect(studio.mixer.loaded.size).toBe(0);
    expect(studio.shown.view.live!.track.id).toMatch(/^jam-/);
  });

  it('that no song can follow leaves the band playing, and says why', async () => {
    const studio = await playing();
    for (const { id } of studio.tracks) studio.mac.broken.add(id);
    await studio.choose(false);
    await bandGoesOn(studio, 4);
    expect(studio.shown.view.wish.remixer!.on).toBe(true);
    expect(studio.shown.view.jam).not.toBeNull();
    expect(studio.shown.view.message).toMatch(/songs will not play/);
    await studio.wait(30);
    expect(studio.shown.view.message ?? '').not.toMatch(/songs will not play/);
  });

  it('a hundred times at any moment never holds more than two decoded things', async () => {
    const random = seededRandom(22);
    const studio = await playing();
    const { found, look } = listenTo(studio);
    let remixes = true;
    for (let change = 0; change < 100; change++) {
      await studio.choose((remixes = !remixes));
      await studio.wait(random() ** 2 * 16, look, 0.1 + Math.floor(random() * 3) * 0.1);
    }
    expect(found.inMemory).toBeLessThanOrEqual(2);
    expect(studio.player.peakBytes).toBeLessThanOrEqual(MOST_DECODED_BYTES);
    expect(found.silentS).toBeLessThanOrEqual(TWO_BEATS_S);
    await studio.wait(15);
    expect(found.songs + found.loops).toBeGreaterThan(0);
  });
});
