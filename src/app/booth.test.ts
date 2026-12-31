import { describe, expect, it, vi } from 'vitest';
import { steadyTrack } from '../core/fake-tracks.ts';
import { chapterAt } from '../core/jam/course.ts';
import { fakePack, fakePackFile } from '../core/jam/fake-pack.ts';
import { openingOf, soundOf, soundsOf } from '../core/jam/hand.ts';
import { momentAt, nextVariation } from '../core/jam/jam.ts';
import {
  PAD_LAYERS,
  parsePack,
  PARTS,
  ROOM_IDS,
  ROOMS,
  STYLES,
  type Part,
  type StyleId,
} from '../core/jam/loops.ts';
import { MOST_DECODED_BYTES } from '../core/jam/ports.ts';
import { beatOf, frameOf } from '../core/jam/score.ts';
import { seededRandom } from '../core/lib/random.ts';
import { SoundNotStarted, SourceUnreachable, type Crate, type TrackFile } from '../core/ports.ts';
import { REMIX_PREFIX } from '../core/wish.ts';
import { HeldSource } from './booth.ts';
import type { JamView } from './jam-view.ts';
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
const placeOf = ({ shown }: FakeStudio, style: StyleId) =>
  shown.view.jam!.places.find((place) => place.style === style)!;
const nextOf = ({ shown }: FakeStudio) => shown.view.jam!.next;
const brainOf = ({ booth }: FakeStudio) => booth['jam']!['state'];
/** Another genre than the one that plays and the next one. */
const farOf = (studio: FakeStudio) =>
  STYLES.find((style) => placeOf(studio, style).state === 'away')!;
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
      ...{ tracks: [], section: null, wish: { remixer: { on: true, chosen: [], styles: [] } } },
      jam: { hand: [], guest: null, next: { inBars: null, canGoOn: true, canGoBack: false } },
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
    expect(layersOf(studio)).toEqual(expect.arrayContaining(['hats', 'band']));
    expect(session.view().phase).toBe('IDLE');
    expect(mixer.loaded.size).toBe(0);
  });

  it('begins with a genre that is locked in, and any may follow when it is taken back', async () => {
    for (const style of ['cumbia', 'metal'] as const) {
      const studio = await fakeStudio();
      const { booth } = studio;
      booth.lock(style);
      expect(placeOf(studio, style)).toEqual({ style, state: 'next', isLocked: true });
      booth.lock(style);
      expect(placeOf(studio, style).isLocked).toBe(false);
      booth.lock(style);
      await studio.start();
      await studio.until(() => studio.shown.view.live !== null);
      expect(placeOf(studio, style)).toEqual({ style, state: 'here', isLocked: true });
      // Nothing else is allowed.
      expect(nextOf(studio).style).toBe(style);
    }
  });

  it('begins with what the listener put on the card', async () => {
    const studio = await fakeStudio();
    const { booth, player } = studio;
    const first = nextOf(studio);
    booth.browse(1);
    expect(nextOf(studio)).toMatchObject({ canGoBack: true, mine: true });
    expect(nextOf(studio).parts).not.toEqual(first.parts);
    booth.browse(-1);
    expect(nextOf(studio).parts).toEqual(first.parts);
    booth.browse(1);
    const songOf = (part: Part) => nextOf(studio).parts.find((each) => each.part === part)!.song;
    const before = songOf('drums');
    booth.swap('drums');
    expect(songOf('drums')).not.toBe(before);
    const { hand } = brainOf(studio).next;
    // There is nothing to bring forward yet.
    booth.mixNext();
    await studio.start();
    await studio.until(() => layersOf(studio).length > 0);
    expect(brainOf(studio).chapters[0]!.hand).toEqual(hand);
    const played = player.scores[0]!.clips.map(({ sound }) => sound);
    expect(played).toContain(soundOf(fakePack(), hand, 'drums'));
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
    expect(shown.view.wish).toEqual({ ...wish, remixer: { on: false, chosen: [], styles: [] } });
    booth.setWish({ leftOut: ['song-1'] });
    expect(shown.view.wish.leftOut).toEqual(['song-1']);
  });

  it('has the genres that are locked in, in their order, so that they come back after a reload', async () => {
    const studio = await playing({}, 1);
    const { booth, shown } = studio;
    const { wish } = shown.view;
    for (const style of ['cumbia', 'rock', 'house'] as const) booth.lock(style);
    booth.lock('rock');
    const { remixer } = booth.choices.wish!;
    expect(remixer).toEqual({ on: true, chosen: [], styles: ['house', 'cumbia'] });
    expect(shown.view.wish).toEqual({ ...wish, remixer });
    const reloaded = await fakeStudio({ wish: booth.choices.wish!, seed: 7 });
    const locked = reloaded.shown.view.jam!.places.filter(({ isLocked }) => isLocked);
    expect(locked.map(({ style }) => style)).toEqual(['house', 'cumbia']);
    expect(['house', 'cumbia']).toContain(nextOf(reloaded).style);
  });

  it('keeps them whatever else is wished, and in a library without loops', async () => {
    const studio = await playing({}, 1);
    const { booth, loops } = studio;
    const stylesOf = (each: FakeStudio) => each.booth.choices.wish!.remixer?.styles;
    booth.lock('house');
    // Whoever chooses the DJ says nothing about the genres.
    await studio.choose(false);
    await studio.wait(10);
    expect(stylesOf(studio)).toEqual(['house']);
    loops.shelf = null;
    await booth.refresh();
    await studio.wait(1);
    booth.setWish({ moods: [] });
    expect(stylesOf(studio)).toEqual(['house']);
    const asleep = await fakeStudio({ wish: booth.choices.wish!, isAwake: false });
    expect(stylesOf(asleep)).toEqual(['house']);
    asleep.setAwake(true);
    await asleep.booth.refresh();
    await settle();
    await asleep.choose(true);
    expect(nextOf(asleep).style).toBe('house');
    // Only an empty list lets them all go.
    asleep.booth.setWish({ remixer: { on: true, chosen: [], styles: [] } });
    expect(stylesOf(asleep)).toEqual([]);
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

describe('the grid in the sheet', () => {
  it('is read by nobody on the way to the screen, so a tick does not work it out', async () => {
    const studio = await playing({}, 5);
    const jam = studio.booth['jam']!;
    const describePads = jam.pads.bind(jam);
    let reads = 0;
    const get = (view: JamView, key: string) => {
      if (key === 'hand') reads++;
      return Reflect.get(view, key);
    };
    vi.spyOn(jam, 'pads').mockImplementation(() => new Proxy(describePads(), { get }));
    await studio.wait(3);
    studio.booth.toggle('kick');
    expect(reads).toBe(0);
    expect(studio.shown.view.jam!.hand).toHaveLength(PAD_LAYERS.length);
    expect(reads).toBe(1);
  });
});

describe('what moves with the sound', () => {
  it('hears both variations in the one mix there is', async () => {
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

  it('for a moment leaves the opening that the listener put together', async () => {
    const studio = await fakeStudio();
    const { booth, loops, shown } = studio;
    await studio.wait(1);
    booth.browse(1);
    loops.isSlow = true;
    booth.browse(1);
    booth.swap('bed');
    const { hand } = brainOf(studio).next;
    loops.isAwake = false;
    loops.deliver();
    await studio.wait(1);
    expect(shown.view.offline).toBe(true);
    expect(nextOf(studio)).toMatchObject({ state: 'loading', mine: true });
    loops.isAwake = true;
    loops.isSlow = false;
    // The clock of the sound stands still, so the page asks.
    await booth.refresh();
    await studio.wait(1);
    expect(shown.view.offline).toBe(false);
    expect(brainOf(studio).next.hand).toBe(hand);
    expect(nextOf(studio)).toMatchObject({ state: 'ready', mine: true, canGoBack: true });
  });

  it('is not waited for by a start, nor by a song that plays: the phone opens with what it holds', async () => {
    for (const isSinging of [false, true]) {
      const studio = await playing({ songs: 2 }, 60);
      const { booth } = studio;
      await studio.choose(false);
      await studio.until(() => studio.heard().songs.length > 0, 20);
      await studio.wait(10);
      if (!isSinging) {
        void studio.session.leave();
        await studio.wait(3);
      }
      studio.setAwake(false);
      booth.lose();
      await studio.choose(true);
      const { found, look } = listenTo(studio);
      if (!isSinging) await studio.start();
      const tookS = await studio.until(() => layersOf(studio).length > 0, 20, look);
      expect(tookS).toBeLessThan(5);
      if (isSinging) expect(found.silences).toEqual([]);
    }
  });

  it('before the loops are known keeps the choice, and finds them when it is back', async () => {
    const studio = await fakeStudio({ isAwake: false });
    const { shown, booth } = studio;
    expect(shown.view).toMatchObject({ jam: null, offline: true, canStart: false });
    expect(shown.view.wish.remixer).toEqual({ on: true, chosen: [], styles: [] });
    expect(booth.choices.wish!.remixer).toEqual({ on: true, chosen: [], styles: [] });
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

describe('where nobody has chosen a DJ yet', () => {
  it('the Remixer plays if there are loops, also beside recorded remixes', async () => {
    const { shown } = await fakeStudio({ remixes: null, recordings: remixesOf(4) });
    expect(shown.view.wish.remixer!.on).toBe(true);
    expect(shown.view.jam).not.toBeNull();
  });

  it('nothing can start before it is known who plays, and nobody is asked to choose', async () => {
    const studio = await fakeStudio({ remixes: null, isAwake: false });
    const { booth, mac, loops, shown } = studio;
    mac.isAwake = true;
    await booth.refresh();
    expect(shown.view).toMatchObject({ canStart: false, offline: true });
    expect(shown.view.wish.remixer).toBeUndefined();
    loops.isAwake = true;
    loops.shelf = null;
    await booth.refresh();
    await settle();
    // Without loops there is one DJ, as ever.
    expect(shown.view).toMatchObject({ canStart: true, offline: false, jam: null });
    expect(booth.choices.wish!.remixer).toBeUndefined();
  });
});

describe('whether the DJ was chosen', () => {
  it('is known after a tap, and not before', async () => {
    const { booth, choose } = await fakeStudio({ remixes: null });
    expect(booth.hasChosenDj).toBe(false);
    await choose(false);
    expect(booth.hasChosenDj).toBe(true);
    expect(booth.choices.wish!.remixer!.on).toBe(false);
  });

  it('is not forgotten in an evening without loops', async () => {
    const { booth, shown } = await fakeStudio({ remixes: false, pack: null });
    await booth.refresh();
    expect(shown.view.wish.remixer).toBeUndefined();
    expect(booth.choices.wish!.remixer!.on).toBe(false);
    expect(booth.hasChosenDj).toBe(true);
  });

  it.each([
    { taps: [false], songsFirst: true },
    { taps: [false], songsFirst: false },
    { taps: [false, true], songsFirst: true },
    { taps: [false, true], songsFirst: false },
  ])('does not matter if the loops never come, $taps $songsFirst', async (order) => {
    const { booth, mac, loops, shown, choose } = await fakeStudio({ isAwake: false });
    const songsCome = async () => {
      mac.isAwake = true;
      await booth.refresh();
    };
    if (order.songsFirst) await songsCome();
    for (const on of order.taps) await choose(on);
    if (!order.songsFirst) await songsCome();
    expect(shown.view.wish.remixer!.on).toBe(order.taps.at(-1));
    loops.isAwake = true;
    loops.shelf = null;
    await booth.refresh();
    await settle();
    expect(shown.view.wish.remixer).toBeUndefined();
    expect(shown.view).toMatchObject({ jam: null, canStart: true });
  });
});

describe('while a song plays and the loops are late', () => {
  /** A song plays because the Selector was tapped, or because there were no loops. */
  const singing = async (options: Parameters<typeof fakeStudio>[0]) => {
    const studio = await fakeStudio(options);
    studio.mac.isAwake = true;
    await studio.booth.refresh();
    return studio;
  };

  it('the Remixer that was tapped takes over as soon as they come', async () => {
    const studio = await singing({ remixes: null, isAwake: false });
    const { booth, loops, shown } = studio;
    await studio.choose(false);
    await studio.start();
    await studio.wait(5);
    await studio.choose(true);
    loops.isAwake = true;
    await booth.refresh();
    await studio.until(() => layersOf(studio).length > 0);
    expect(shown.view.wish.remixer!.on).toBe(true);
    expect(booth.choices.wish!.remixer!.on).toBe(true);
  });

  it('the song goes on if nobody tapped, and the Selector is not remembered for it', async () => {
    const studio = await singing({ remixes: true, pack: null });
    const { booth, loops, shown } = studio;
    await studio.start();
    await studio.wait(5);
    loops.shelf = fakePack();
    await booth.refresh();
    await studio.wait(5);
    expect(layersOf(studio)).toEqual([]);
    expect(shown.view.wish.remixer!.on).toBe(false);
    expect(booth.hasChosenDj).toBe(false);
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
    expect(shown.view.wish.remixer).toEqual({ on: true, chosen: [], styles: [] });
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
    const reads = loops.reads.length;
    await booth.refresh();
    await studio.wait(1);
    // The evening goes on with what the phone holds of the old ones, and nobody asks for the others.
    expect(loops.reads).toHaveLength(reads);
    const chapters = () => brainOf(studio).chapters.length;
    const before = chapters();
    const { found, look } = listenTo(studio);
    let loading = 0;
    await studio.wait(300, () => {
      look();
      if (nextOf(studio).state === 'loading') loading++;
    });
    expect(found).toMatchObject({ silences: [], songs: 0 });
    expect(loading).toBe(0);
    expect(chapters() - before).toBeGreaterThan(1);
    expect(loops.reads).toHaveLength(reads);
    const { sound } = player.scores.at(-1)!.clips[0]!;
    expect(fakePack().loops.has(sound) || fakePack().effects.has(sound)).toBe(true);
    // The same ones again are no news, though the Mac sends them anew.
    loops.shelf = parsePack(fakePackFile())!;
    await booth.refresh();
    await studio.wait(5);
    expect(studio.shown.view.phase).not.toBe('IDLE');
  });
});

describe('a file that is gone for good', () => {
  /** A next variation whose kick the phone does not hold yet. */
  async function choosing(seed: number) {
    const studio = await playing({ seed }, 3);
    const { booth, loops } = studio;
    loops.isSlow = true;
    do booth.browse(1);
    while (booth['shelf'].holds(brainOf(studio).next.hand.kick[0]!));
    return { studio, hand: brainOf(studio).next.hand };
  }

  it('gives its variation up at once for another one of the genre', async () => {
    for (let seed = 1; seed <= 4; seed++) {
      const { studio, hand } = await choosing(seed);
      const { loops } = studio;
      const { style } = nextOf(studio);
      loops.missing.add(hand.kick[0]!);
      loops.isSlow = false;
      loops.deliver();
      await studio.wait(1);
      expect(brainOf(studio).next.hand.kick).not.toContain(hand.kick[0]);
      // The listener did not choose this one.
      expect(nextOf(studio)).toMatchObject({ style, state: 'ready', mine: false });
      studio.booth.swap('drums');
      expect(nextOf(studio).mine).toBe(true);
    }
  });

  it('is not one that waits for the Mac to come back', async () => {
    const { studio, hand } = await choosing(1);
    const { loops } = studio;
    loops.isAwake = false;
    loops.deliver();
    await studio.wait(4);
    expect(studio.shown.view.offline).toBe(true);
    expect(brainOf(studio).next.hand).toBe(hand);
    loops.isAwake = true;
    loops.isSlow = false;
    await studio.wait(6);
    expect(brainOf(studio).next.hand).toBe(hand);
    expect(nextOf(studio)).toMatchObject({ state: 'ready', mine: true });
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

  /** Only a genre in another tempo may come from now on, and soon. */
  function askForOtherTempo(studio: FakeStudio) {
    const { chapters, pack } = brainOf(studio);
    const { room } = chapters.at(-1)!;
    studio.booth.lock(pack.styles.find((style) => !pack.rooms.get(style)!.includes(room))!);
    studio.booth.mixNext();
  }

  it('ends where the DJ changes the tempo', async () => {
    for (let seed = 1; seed <= 4; seed++) {
      const studio = await playing({ seed }, 1);
      const { booth, player, mixer } = studio;
      askForOtherTempo(studio);
      const changeS = () =>
        player.scores
          .at(-1)!
          .tempo.map(({ frame }) => frame / 48_000)
          .find((atS) => atS > mixer.timeS + 0.1 && atS < mixer.timeS + 7);
      await studio.until(() => changeS() !== undefined);
      const endS = changeS()!;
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
      const roomOf = ({ build: { beatTimesS } }: typeof build) => {
        const beatFrames = (beatTimesS[1]! - beatTimesS[0]!) * 48_000;
        return ROOM_IDS.find((id) => Math.abs(ROOMS[id].beatFrames - beatFrames) < 0.1);
      };
      expect(roomOf(next)).toBeDefined();
      expect(roomOf(next)).not.toBe(roomOf(build));
    }
  });

  it('never runs over a change of tempo, also when a tap brings that about while it is held', async () => {
    for (let seed = 1; seed <= 6; seed++) {
      const studio = await playing({ seed }, 9 * seed);
      const { booth, player } = studio;
      const { length } = player.scores.at(-1)!.tempo;
      booth.holdBuild(true);
      const [build] = buildsOf(studio);
      if (build?.type !== 'startBuild') throw new Error('no roll');
      await studio.wait(0.1);
      askForOtherTempo(studio);
      await studio.until(() => player.scores.at(-1)!.tempo.length > length);
      const change = player.scores.at(-1)!.tempo[length]!;
      expect(build.build.endS).toBeLessThanOrEqual(change.frame / 48_000 + 1e-6);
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

  it('take out one layer after the other, and the kick comes back after 4 bars of nothing', async () => {
    const studio = await playing();
    const { booth } = studio;
    const barS = beatS(studio, 4) - beatS(studio, 0);
    const isSilent = () => layersOf(studio).filter(isPad).length === 0;
    // The DJ goes on with whatever is left, until the listener has taken out all that it brings.
    const isAllMine = () => padsOf(studio).every(({ mine, state }) => mine || state === 'out');
    for (let tap = 0; tap < 30 && !(isAllMine() && isSilent()); tap++) {
      const sounding = padsOf(studio).find(({ state }) => state === 'in' || state === 'leaving');
      if (sounding) booth.toggle(sounding.layer);
      await studio.wait(1);
    }
    expect(isAllMine() && isSilent()).toBe(true);
    const quietS = await studio.until(() => !isSilent());
    expect(layersOf(studio).filter(isPad)).toContain('kick');
    expect(quietS).toBeLessThanOrEqual(4 * barS);
    expect(quietS).toBeGreaterThan(2 * barS);
  });
  const isPad = (layer: string) => (PAD_LAYERS as readonly string[]).includes(layer);

  it('bring in what they asked for as soon as its loop is decoded, without any tick', async () => {
    const studio = await playing();
    const { booth, loops, shown, player } = studio;
    const loopsOf = (state: string) =>
      shown.view.jam!.hand.flatMap((row) => row.loops.filter((loop) => loop.state === state));
    loops.isSlow = true;
    const far = loopsOf('out').find(({ sound }) => !booth['shelf'].holds(sound))!;
    booth.put(far.sound);
    expect(loopsOf('loading')).toEqual([{ ...far, state: 'loading' }]);
    const { length } = player.scores;
    loops.deliver();
    // On a locked phone the next tick would come only after a second.
    for (let i = 0; i < 6; i++) {
      studio.mixer.timeS += 0.05;
      studio.mixer.alarms.ring();
      await settle();
    }
    expect(player.scores.length).toBeGreaterThan(length);
    expect(loopsOf('loading')).toEqual([]);
    await studio.until(() => loopsOf('in').some(({ sound }) => sound === far.sound), 10);
  });

  it('do nothing while the other DJ plays', async () => {
    const { booth, player, shown, mixer } = await playingSongs();
    const { commands } = mixer;
    const before = commands.length;
    const { wish } = shown.view;
    booth.lock('rock');
    booth.browse(1);
    booth.swap('drums');
    booth.toggle('kick');
    booth.drop();
    booth.guest();
    expect(player.scores).toHaveLength(0);
    expect(commands).toHaveLength(before);
    expect(shown.view.jam).toBeNull();
    expect(booth.choices.wish).toBe(wish);
  });
});

describe('the card of what comes next', () => {
  /** Every file takes so long. */
  const slowly = ({ loops, mixer }: FakeStudio, fileS: number) => {
    loops.isSlow = true;
    let atS = mixer.timeS;
    return () => {
      if (mixer.timeS < atS + fileS) return;
      atS = mixer.timeS;
      loops.deliver();
    };
  };

  it('shows a genre that is locked in at once, also when its files are still on their way', async () => {
    const studio = await playing();
    const { booth, loops } = studio;
    loops.isSlow = true;
    const far = farOf(studio);
    booth.lock(far);
    expect(nextOf(studio)).toMatchObject({ style: far, state: 'loading', mine: false });
    expect(placeOf(studio, far)).toMatchObject({ state: 'next', isLocked: true });
    loops.isSlow = false;
    loops.deliver();
    await studio.wait(1);
    expect(nextOf(studio)).toMatchObject({ style: far, state: 'ready' });
    await studio.until(() => placeOf(studio, far).state === 'here', 60);
    await bandGoesOn(studio, 10);
  });

  it('keeps what plays for as many rounds as Loop was tapped, and lets go with Mix now', async () => {
    const studio = await playing();
    const { booth, shown } = studio;
    const { inBars, style } = nextOf(studio);
    const loopOf = () => shown.view.jam!.again;
    expect(loopOf()).toEqual({ rounds: 0, isMost: false, canTap: true });
    booth.again();
    booth.again();
    expect(loopOf()).toMatchObject({ rounds: 2 });
    expect(nextOf(studio)).toMatchObject({ inBars: inBars! + 64, style });
    booth.mixNext();
    expect(loopOf()).toMatchObject({ rounds: 0 });
    expect(nextOf(studio).inBars).toBeLessThanOrEqual(inBars!);
  });

  it('brings what it shows, sooner after Mix Next', async () => {
    const studio = await playing();
    const { booth, shown } = studio;
    booth.browse(1);
    booth.swap('voice');
    const { hand } = brainOf(studio).next;
    const { inBars } = nextOf(studio);
    expect(shown.view.canMixNext).toBe(true);
    booth.mixNext();
    expect(nextOf(studio).inBars).toBeLessThan(inBars!);
    expect(shown.view.canMixNext).toBe(false);
    await studio.until(() => shown.view.live!.track.id === 'jam-1', 60);
    expect(brainOf(studio).chapters[1]!.hand).toEqual(hand);
  });

  it.each([
    ['on and on', [1, 1, 1, 1, 1, 1, 1, 1, 1, 1]],
    ['back and forth', [1, 1, -1, 1, 1, -1, 1, 1, -1, 1]],
    ['there and back again', [1, 1, 1, 1, 1, -1, -1, -1, -1, -1]],
  ] as const)(
    'can be browsed %s, ten taps in two seconds, while files take long',
    async (_, steps) => {
      for (const [seed, startS] of [
        [1, 5],
        [2, 40],
        [3, 80],
      ] as const) {
        const studio = await playing({ seed }, startS);
        const { booth, loops, shown } = studio;
        const { found, look } = listenTo(studio);
        const deliver = slowly(studio, 0.4);
        const lookAndDeliver = () => {
          look();
          deliver();
        };
        const { length } = loops.reads;
        for (const step of steps) {
          booth.browse(step);
          await studio.wait(0.2, lookAndDeliver);
        }
        const { hand } = nextVariationOf(studio);
        // What was passed by does not hold up what is shown: at most 3 files of it are on their way.
        const tookS = await studio.until(
          () => nextOf(studio).state === 'ready',
          20,
          lookAndDeliver,
        );
        expect(tookS).toBeLessThan(4);
        const reads = loops.reads.slice(length);
        expect(new Set(reads).size).toBe(reads.length);
        // What the change of variation needs at the same moment can come first.
        const isThere = () =>
          soundsOf(fakePack(), hand).every((id) => booth['shelf'].ready.has(id));
        expect(await studio.until(isThere, 20, lookAndDeliver)).toBeLessThan(3);
        const { number } = chapterAt(brainOf(studio), beatNow(studio));
        await studio.until(
          () => shown.view.live!.track.id === `jam-${number + 1}`,
          180,
          lookAndDeliver,
        );
        expect(brainOf(studio).chapters[number + 1]!.hand).toEqual(hand);
        expect(found).toMatchObject({ silences: [], songs: 0 });
        expect(found.bytes).toBeLessThanOrEqual(MOST_DECODED_BYTES);
      }
    },
  );
  const beatNow = (studio: FakeStudio) => beatOf(brainOf(studio).tempo, studio.player.nowFrame());
  const nextVariationOf = (studio: FakeStudio) =>
    nextVariation(brainOf(studio), momentAt(brainOf(studio), studio.player.nowFrame()).beat);

  it('gives up the files of what was passed by, never those of what plays and of what comes next', async () => {
    const studio = await fakeStudio();
    const { booth, loops } = studio;
    // So large that 48 of them fit.
    loops.fileBytes = 1_000_000;
    await studio.start();
    await studio.wait(10);
    const shelf = booth['shelf'];
    const passedBy = new Set<string>();
    for (let tap = 0; tap < 20; tap++) {
      soundsOf(fakePack(), nextVariationOf(studio).hand).forEach((id) => passedBy.add(id));
      booth.browse(1);
      if (tap % 5 === 0) booth.swap(PARTS[tap % PARTS.length]!);
      await studio.wait(0.5);
      const { chapters } = brainOf(studio);
      const needed = [chapters[0]!, nextVariationOf(studio)].flatMap(({ hand }) =>
        soundsOf(fakePack(), hand),
      );
      expect(needed.filter((id) => !shelf.holds(id))).toEqual([]);
      expect(shelf.fileBytes).toBeLessThanOrEqual(48e6);
      expect(studio.player.report.bytes).toBeLessThanOrEqual(MOST_DECODED_BYTES);
      for (const id of needed) passedBy.delete(id);
    }
    expect([...passedBy].filter((id) => !shelf.holds(id)).length).toBeGreaterThan(20);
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
      expect(found.twoKicksS).toBeLessThanOrEqual(0.7);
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
      expect(found.twoKicksS).toBeLessThanOrEqual(0.7);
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

  it('begins with the loops it has, whatever is tapped while the song fades', async () => {
    const studio = await playingSongs();
    const { booth, loops } = studio;
    loops.isSlow = true;
    await studio.choose(true);
    // Only the files of the opening come.
    const jam = booth['jam']!;
    const { style, hand } = brainOf(studio).next;
    const deliver = () => openingOf(fakePack(), hand).forEach((id) => loops.deliver(id));
    await studio.until(() => jam.isHeld, 5, deliver);
    const { found, look } = listenTo(studio);
    await studio.until(() => studio.session.view().phase === 'IDLE', 5, look);
    const far = STYLES.find((each) => each !== style)!;
    // The card says itself that it cannot be changed any more.
    expect(nextOf(studio).canGoOn).toBe(false);
    booth.lock(far);
    booth.browse(1);
    for (const part of PARTS) booth.swap(part);
    expect(jam.isHeld).toBe(true);
    await studio.wait(20, look);
    expect(found).toMatchObject({ silences: [], songs: 0 });
    expect(placeOf(studio, style).state).toBe('here');
    expect(nextOf(studio).style).toBe(far);
    loops.isSlow = false;
    loops.deliver();
    await studio.until(() => placeOf(studio, far).state === 'here', 60);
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
