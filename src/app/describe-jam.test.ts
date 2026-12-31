import { describe, expect, it } from 'vitest';
import { chapterAt, endOf, phrasesOf } from '../core/jam/course.ts';
import { anyTap, FakeEvening } from '../core/jam/fake-evening.ts';
import { fakePack } from '../core/jam/fake-pack.ts';
import { bedOf, openingOf, soundOf, soundsOf } from '../core/jam/hand.ts';
import {
  momentAt,
  nextVariation,
  type Chapter,
  type Hand,
  type JamState,
  type NextChapter,
  type Phrase,
  type PhraseKind,
  type Tap,
  type Variation,
} from '../core/jam/jam.ts';
import {
  isOneHome,
  PAD_LAYERS,
  PARTS,
  STYLES,
  type Home,
  type Loop,
  type PadLayer,
  type SoundId,
} from '../core/jam/loops.ts';
import { beatOf, frameOf, type Beat, type Clip, type Stretch } from '../core/jam/score.ts';
import { seededRandom } from '../core/lib/random.ts';
import { describeBeforeStart, describeJam, describeJamMoment, type Stock } from './describe-jam.ts';
import type { JamView, PadState, PartView } from './jam-view.ts';

const pack = fakePack();
const REPORT = { late: 0, longestWaitS: 1, bytes: 84e6 };
const loopsOf = (home: Home, layer: PadLayer): Loop[] =>
  [...pack.loops.values()].filter((loop) => isOneHome(loop, home) && loop.layer === layer);
const idsOf = (loops: readonly Loop[]) => loops.map(({ id }) => id);

/** Two beds, one of each drum with a second one of the hats, and a voice and a riff that fit both beds. */
function handOf(home: Home): Hand {
  const beds = loopsOf(home, 'band').map(({ bed }) => bed!);
  const first = (layer: PadLayer, count = 1) => idsOf(loopsOf(home, layer).slice(0, count));
  const fitting = (layer: PadLayer) => {
    const fits = ({ over }: Loop) => beds.slice(0, 2).every((bed) => over.includes(bed));
    return idsOf(loopsOf(home, layer).filter(fits)).slice(0, 1);
  };
  return {
    beds: [beds[0]!, beds[1]!],
    ...{ kick: first('kick'), snare: first('snare'), hats: first('hats', 2), perc: first('perc') },
    ...{ riff: fitting('riff'), voice: fitting('voice') },
  };
}
const partOf = (bed: string, layer: 'bass' | 'band') =>
  [...pack.loops.values()].find((loop) => loop.bed === bed && loop.layer === layer)!;

const ROCK = { style: 'rock', room: 'fast' } as const;
const METAL = { style: 'metal', room: 'fast' } as const;
const CUMBIA = { style: 'cumbia', room: 'slow' } as const;
const rock = handOf(ROCK);
const metal = handOf(METAL);
const cumbia = handOf(CUMBIA);

const phrases = (from: Beat, ...kinds: PhraseKind[]): Phrase[] =>
  kinds.map((kind, i) => ({ kind, from: from + 32 * i, beats: 32, halves: [], ending: 'none' }));
const chapter = (change: Partial<Chapter> & Variation): Chapter => ({
  ...{ number: 0, way: 'open', from: 0, turn: [0, 0], tapped: false },
  ...{ seen: [change], at: 0 },
  phrases: phrases(change.from ?? 0, 'open', 'groove', 'break', 'peak', 'groove'),
  ...change,
});
const clip = (layer: Clip['layer'], sound: SoundId, from: Beat, to: Beat | null = null): Clip => ({
  ...{ layer, sound, from, to },
  anchor: Math.floor(from / 32) * 32,
});
const band = (hand: Hand, from: Beat, to: Beat | null = null): Clip[] => [
  clip('kick', hand.kick[0]!, from, to),
  clip('hats', hand.hats[0]!, from, to),
  clip('bass', partOf(hand.beds[0], 'bass').id, from, to),
  clip('band', partOf(hand.beds[0], 'band').id, from, to),
];

/** The first beat is heard after one second, in the fast room. */
const FAST: readonly Stretch[] = [{ beat: 0, frame: 48_000, room: 'fast' }];
const opening = chapter({ ...ROCK, hand: rock });
const upNext = (home: Home, hand: Hand, from: Beat): NextChapter => ({
  ...{ ...home, hand, from, way: null, tapped: false, seen: [{ ...home, hand }], at: 0 },
  after: null,
});
const jam = (change: Partial<JamState> = {}): JamState => ({
  ...{ pack, seed: 1, nights: [], locked: [], taps: 0, tempo: FAST, gestures: [], writtenTo: 160 },
  chapters: [opening],
  next: upNext(METAL, metal, 160),
  ...{ again: null, holds: [], waiting: [], asked: [] },
  lines: [{ from: 0, stack: {}, bed: rock.beds[0], anchor: 0 }],
  clips: band(rock, 0),
  ...change,
});
const everything = new Set([...pack.loops.keys(), ...pack.effects.keys()]);
const at = (state: JamState, beat: Beat) => frameOf(state.tempo, beat);
const moment = (state: JamState, beat: Beat, ready = everything) =>
  describeJamMoment(state, ready, at(state, beat));
/** Every loop that is on the phone is decoded, and the Mac has the others. */
const stockOf = (ready: ReadonlySet<SoundId>, atHand = everything): Stock => ({
  ...{ ready, atHand, report: REPORT },
  holds: (id) => ready.has(id),
});
const pads = (state: JamState, beat: Beat, ready = everything) =>
  describeJam(state, stockOf(ready), at(state, beat));
const without = (...sounds: readonly SoundId[]) =>
  new Set([...everything].filter((id) => !sounds.includes(id)));
const layer = (state: JamState, beat: Beat, name: PadLayer, ready = everything) =>
  pads(state, beat, ready).layers.find((view) => view.layer === name)!;

describe('a variation', () => {
  it('is shown like a song, up to the planned next one', () => {
    const view = moment(jam(), 40);
    expect(view).toMatchObject({
      phase: 'CRUISING',
      locked: false,
      mix: null,
      message: null,
      canMixNext: true,
      bpm: expect.closeTo(138.889, 3),
      live: {
        track: { id: 'jam-0', title: 'Rock' },
        ready: true,
        ...{ beat: 40, bpm: expect.closeTo(138.889, 3), beatsPerBar: 4 },
        positionS: expect.closeTo(40 * 0.432, 6),
        lengthS: expect.closeTo(160 * 0.432, 6),
        // The peak is its fourth phrase.
        liftBars: [24],
        mixWindow: null,
      },
      next: { track: { id: 'jam-1', title: 'Metal' }, ready: true, beat: null, bpm: null },
    });
  });

  it('names the songs that sound, three at most, those that are heard best first', () => {
    const sounding = band(rock, 0).map(({ sound }) => pack.loops.get(sound)!.songId);
    const voice = loopsOf(ROCK, 'voice').find(({ songId }) => !sounding.includes(songId))!;
    const bed = partOf(rock.beds[0], 'band');
    const kick = pack.loops.get(rock.kick[0]!)!;
    const songs = (state: JamState, beat: Beat) => moment(state, beat).live!.track.artist!;
    const singing = jam({ clips: [...band(rock, 0), clip('voice', voice.id, 32, 64)] });
    const named = (...loops: Loop[]) => [...new Set(loops.map(({ song }) => song))].join(', ');
    expect(songs(singing, 40)).toBe(named(voice, bed, kick));
    expect(songs(singing, 70).split(', ')).not.toContain(voice.song);
    // Also in the two beats before a line in which nothing sounds.
    const resting = jam({ clips: [...band(rock, 0, 30), ...band(rock, 32)] });
    expect(songs(resting, 31)).toBe(songs(resting, 33));
  });

  it('counts in to its first beat', () => {
    const view = describeJamMoment(jam(), everything, 24_000);
    expect(view.live).toMatchObject({ positionS: 0, beat: expect.closeTo(-24_000 / 20_736, 6) });
    expect(view.phase).toBe('CRUISING');
  });

  it('says when a drop comes', () => {
    expect(moment(jam(), 62).message).toBeNull();
    expect(moment(jam(), 80).message).toBe('Drop in 4 bars');
    expect(moment(jam(), 93).message).toBe('Drop in 1 bar');
    expect(pads(jam(), 80).dropInBars).toBe(4);
    expect(pads(jam(), 97).dropInBars).toBeNull();
  });

  it('names the songs of the next one, and says whether it can begin', () => {
    const songOf = (id: SoundId) => pack.loops.get(id)!.song;
    const songs = [metal.voice[0]!, metal.riff[0]!, partOf(metal.beds[0], 'band').id].map(songOf);
    const { next } = moment(jam(), 40);
    expect(next!.track.artist).toBe([...new Set(songs)].join(', '));
    expect(next!.ready).toBe(true);
    expect(moment(jam(), 40, without(metal.kick[0]!)).next!.ready).toBe(false);
  });

  it('can be left while the next one would come sooner for it, also when its loops are late', () => {
    const ready = without(metal.kick[0]!);
    expect(moment(jam(), 40, ready).canMixNext).toBe(true);
    // The next line is the one on which it comes anyway.
    expect(moment(jam(), 126).canMixNext).toBe(false);
  });
});

describe('the next variation', () => {
  const carry = chapter({
    ...{ number: 1, ...METAL, hand: metal, way: 'carry', from: 160, turn: [160, 192] },
  });
  const changing = jam({ chapters: [opening, carry], next: upNext(ROCK, rock, 400) });

  it('gets ready 4 bars before, and only its card says when', () => {
    expect(moment(changing, 143)).toMatchObject({ phase: 'CRUISING', message: null, mix: null });
    expect(pads(changing, 150).next).toMatchObject({ style: 'metal', inBars: 3 });
    expect(pads(changing, 157).next.inBars).toBe(1);
    // A tap on the card in the last beat before it counts for the one after it already.
    expect(pads(changing, 159).next.inBars).toBe(61);
    expect(moment(changing, 150)).toMatchObject({
      phase: 'PHASE_LOCKING',
      message: null,
      canMixNext: false,
      next: { track: { id: 'jam-1', title: 'Metal' }, ready: true, beat: -10 },
      mix: { share: 0, lengthS: expect.closeTo(32 * 0.432, 6) },
    });
  });

  it('is shown with the old one while they are mixed, and then alone', () => {
    expect(moment(changing, 168)).toMatchObject({
      phase: 'TRANSITIONING',
      message: 'Blending',
      locked: true,
      mix: { share: 0.25 },
      live: {
        track: { id: 'jam-0' },
        beat: 168,
        mixWindow: { fromS: expect.closeTo(69.12, 6), toS: expect.closeTo(82.944, 6) },
      },
      next: { track: { id: 'jam-1' }, beat: 8, bpm: expect.closeTo(138.889, 3) },
    });
    expect(moment(changing, 192)).toMatchObject({
      phase: 'CRUISING',
      mix: null,
      live: { track: { id: 'jam-1' }, beat: 32 },
      next: { track: { id: 'jam-2' } },
    });
  });

  it.each([
    ['carry', 'Blending'],
    ['guest', 'Handing over'],
    ['drop', 'Dropping'],
    ['cut', 'Dropping'],
    ['hinge', 'Sweeping'],
  ] as const)('that comes by %s has its own words', (way, words) => {
    const state = { ...changing, chapters: [opening, { ...carry, way }] };
    expect(moment(state, 170).message).toBe(words);
  });

  it('that comes with a drop is counted in like any other drop', () => {
    const before = { ...opening, phrases: phrases(0, 'open', 'groove', 'groove', 'break') };
    const drop = chapter({
      ...{ number: 1, ...METAL, hand: metal, way: 'drop', from: 128, turn: [96, 128] },
      phrases: phrases(128, 'peak'),
    });
    const state = jam({ chapters: [before, drop], next: upNext(ROCK, rock, 400) });
    expect(moment(state, 100)).toMatchObject({ phase: 'TRANSITIONING', message: 'Drop in 7 bars' });
    expect(moment(state, 127).message).toBe('Drop in 1 bar');
    expect(moment(state, 128)).toMatchObject({ phase: 'CRUISING', message: null });
  });

  it('in the other tempo counts in with the old beat and goes on with the new one', () => {
    const slow: Stretch = { beat: 160, frame: frameOf(FAST, 160), room: 'slow' };
    const hinge = chapter({
      ...{ number: 1, ...CUMBIA, hand: cumbia, way: 'hinge', from: 160, turn: [152, 160] },
    });
    const state = jam({
      chapters: [opening, hinge],
      tempo: [...FAST, slow],
      next: upNext(ROCK, rock, 400),
    });
    expect(moment(state, 156)).toMatchObject({
      ...{ phase: 'TRANSITIONING', locked: false, bpm: expect.closeTo(138.889, 3) },
      next: { beat: -4, positionS: 0 },
    });
    const view = moment(state, 170);
    expect(view).toMatchObject({ phase: 'CRUISING', bpm: expect.closeTo(104.167, 3) });
    expect(view.live).toMatchObject({ beat: 10, positionS: expect.closeTo(5.76, 6) });
    expect(view.next!.track.id).toBe('jam-2');
  });
});

describe('the pads of the layers', () => {
  const voice = rock.voice[0]!;

  it('show what sounds, whose it is and what is silent', () => {
    const { layers } = pads(jam(), 8);
    expect(layers.map(({ layer }) => layer)).toEqual([
      ...['kick', 'snare', 'hats', 'perc', 'bass', 'band', 'riff', 'voice'],
    ]);
    expect(layers[0]).toEqual({
      ...{ layer: 'kick', state: 'in', style: 'rock', inBeats: null, mine: false },
      song: pack.loops.get(rock.kick[0]!)!.song,
    });
    expect(layers[7]).toMatchObject({ state: 'out', style: null, song: null, inBeats: null });
  });

  it('count the beats until something comes or goes, from 16 on', () => {
    const state = jam({ clips: [...band(rock, 0, 64), clip('voice', voice, 32, 64)] });
    expect(layer(state, 15, 'voice')).toMatchObject({ state: 'out', style: null });
    expect(layer(state, 16, 'voice')).toMatchObject({
      ...{ state: 'coming', inBeats: 16, style: 'rock' },
    });
    expect(layer(state, 28.1, 'voice')).toMatchObject({ state: 'coming', inBeats: 4 });
    expect(layer(state, 31.9, 'voice')).toMatchObject({ state: 'coming', inBeats: 1 });
    expect(layer(state, 32, 'voice')).toMatchObject({ state: 'in', inBeats: null });
    expect(layer(state, 60, 'voice')).toMatchObject({ state: 'leaving', inBeats: 4 });
    expect(layer(state, 60, 'kick')).toMatchObject({ state: 'leaving', inBeats: 4 });
  });

  it('do not call it leaving when another loop follows, or the same one after a rest', () => {
    const [first, second] = rock.hats;
    const swap = jam({ clips: [clip('hats', first!, 0, 32), clip('hats', second!, 32)] });
    expect(layer(swap, 28, 'hats')).toMatchObject({ state: 'in', inBeats: 4 });
    const rest = jam({ clips: [clip('hats', first!, 0, 30), clip('hats', first!, 32)] });
    expect(layer(rest, 28, 'hats')).toMatchObject({ state: 'in', inBeats: null });
    expect(layer(rest, 30, 'hats')).toMatchObject({ state: 'coming', inBeats: 2 });
  });

  it('show what the listener holds, and what is still on its way', () => {
    const state = jam({
      holds: [{ layer: 'bass', sound: null, until: 100 }],
      waiting: [{ tap: { type: 'loop', sound: voice }, sounds: [voice] }],
      clips: band(rock, 0).filter((each) => each.layer !== 'bass'),
    });
    const ready = without(voice);
    expect(layer(state, 40, 'bass')).toMatchObject({ state: 'out', mine: true });
    expect(layer(state, 40, 'voice', ready)).toMatchObject({ state: 'loading', style: 'rock' });
    expect(layer(state, 101, 'bass').mine).toBe(false);
  });

  it('are the listener’s only while they do what the listener wanted', () => {
    const [mine, other] = rock.hats;
    const [own, second] = rock.beds.map((bed) => partOf(bed, 'bass').id);
    const holding = (layer: PadLayer, sound: SoundId | null, ...clips: Clip[]) =>
      jam({ holds: [{ layer, sound, until: 100 }], clips });
    const hats = holding('hats', mine!, clip('hats', mine!, 0, 32), clip('hats', other!, 32, 64));
    expect(layer(hats, 8, 'hats').mine).toBe(true);
    // The loop had to go. What the DJ plays there now is its own choice, and so is the rest after it.
    expect(layer(hats, 40, 'hats')).toMatchObject({ state: 'in', mine: false });
    expect(layer(hats, 70, 'hats')).toMatchObject({ state: 'out', mine: false });
    const back = holding('hats', mine!, clip('hats', mine!, 64));
    expect(layer(back, 50, 'hats')).toMatchObject({ state: 'coming', mine: true });

    // From the tap on, also while the loop before it goes on up to the next bar line.
    const asked = [{ tap: { type: 'loop', sound: mine! }, layer: 'hats', from: 12 }] as const;
    const clips = [clip('hats', other!, 0, 12), clip('hats', mine!, 12)];
    const tapped = { ...holding('hats', mine!, ...clips), asked };
    expect(layer(tapped, 9, 'hats')).toMatchObject({ state: 'in', inBeats: 3, mine: true });

    // A bass changes with its bed and stays wanted.
    const bass = holding('bass', own!, clip('bass', second!, 0, 32));
    expect(layer(bass, 8, 'bass').mine).toBe(true);
    expect(layer(bass, 40, 'bass')).toMatchObject({ state: 'out', mine: false });
    expect(layer(holding('bass', null), 40, 'bass')).toMatchObject({ state: 'out', mine: true });
  });

  it('show a guest that is still on its way on the pad on which it will play', () => {
    const riff = loopsOf(METAL, 'riff')[0]!.id;
    const state = jam({ waiting: [{ tap: { type: 'guest' }, sounds: [riff] }] });
    expect(layer(state, 8, 'riff')).toMatchObject({ state: 'loading', style: 'metal' });
    expect(layer(state, 8, 'voice').state).toBe('out');
    const { song } = pack.loops.get(riff)!;
    expect(pads(state, 8).guest).toEqual({ style: 'metal', song, state: 'loading' });
  });

  it('say when there is nothing that fits', () => {
    const atHand = without(...idsOf(loopsOf(ROCK, 'voice')));
    const { layers } = describeJam(jam(), stockOf(everything, atHand), at(jam(), 8));
    expect(layers[7]).toMatchObject({ layer: 'voice', state: 'none' });
    expect(layers[6]).toMatchObject({ layer: 'riff', state: 'out' });
  });

  it('tell of a guest from another style, up to the end of the phrase if nobody says when it goes', () => {
    const { id: guest, song } = loopsOf(METAL, 'voice')[0]!;
    const state = jam({ clips: [...band(rock, 0), clip('voice', guest, 32, 64)] });
    expect(pads(state, 15).guest).toBeNull();
    expect(pads(state, 20).guest).toEqual({ style: 'metal', song, state: 'coming', inBeats: 12 });
    const here = { style: 'metal', song, state: 'in', barsLeft: 6 };
    expect(pads(state, 41).guest).toEqual(here);
    const open = jam({ clips: [...band(rock, 0), clip('voice', guest, 32)] });
    expect(pads(open, 41).guest).toEqual(here);
    expect(pads(jam({ clips: [clip('voice', voice, 0)] }), 8).guest).toBeNull();
  });

  it('announce no guest that comes with its own variation, or that leaves with it', () => {
    const [own] = metal.voice;
    const coming = chapter({
      ...{ number: 1, ...METAL, hand: metal, way: 'guest', from: 64, turn: [64, 96] },
    });
    const clips = [...band(rock, 0, 64), ...band(metal, 64), clip('voice', own!, 64)];
    const state = jam({ chapters: [opening, coming], clips });
    for (const beat of [50, 63, 70, 100]) expect(pads(state, beat).guest).toBeNull();
    // Before its variation begins, it is one.
    const early = jam({ chapters: [opening, coming], clips: [clip('voice', own!, 32, 64)] });
    expect(pads(early, 40).guest).toMatchObject({ style: 'metal', state: 'in' });
    const late = jam({ chapters: [opening, coming], clips: [clip('voice', voice, 32, 96)] });
    expect(pads(late, 80).guest).toBeNull();
  });
});

describe('the pads of the genres', () => {
  const states = (state: JamState, beat: Beat) =>
    Object.fromEntries(pads(state, beat).places.map(({ style, state }) => [style, state]));
  const lockedIn = ({ places }: JamView) =>
    places.flatMap(({ style, isLocked }) => (isLocked ? [style] : []));

  it('show where the DJ is and where it goes next, all of them in their order', () => {
    expect(pads(jam(), 8).places.map(({ style }) => style)).toEqual([...STYLES]);
    expect(states(jam(), 8)).toMatchObject({ rock: 'here', metal: 'next', cumbia: 'away' });
    const stays = jam({ next: upNext(ROCK, rock, 160) });
    expect(Object.values(states(stays, 8))).not.toContain('next');
  });

  it('show both genres up to the end of the mix, and then what follows', () => {
    const coming = chapter({
      ...{ number: 1, ...METAL, hand: metal, way: 'carry', from: 160, turn: [160, 192] },
    });
    const state = jam({ chapters: [opening, coming], next: upNext(CUMBIA, cumbia, 400) });
    expect(states(state, 100)).toMatchObject({ rock: 'here', metal: 'next', cumbia: 'away' });
    expect(states(state, 170)).toMatchObject({ rock: 'here', metal: 'next', cumbia: 'away' });
    expect(states(state, 192)).toMatchObject({ rock: 'away', metal: 'here', cumbia: 'next' });
  });

  it('say which ones are locked in', () => {
    expect(lockedIn(pads(jam(), 8))).toEqual([]);
    expect(lockedIn(pads(jam({ locked: ['metal', 'cumbia'] }), 8))).toEqual(['metal', 'cumbia']);
  });

  it('say which one the pack has too little of, and that one is never locked in', () => {
    const styles = pack.styles.filter((style) => style !== 'reggaeton');
    const state = jam({ pack: { ...pack, styles }, locked: ['reggaeton'] });
    expect(pads(state, 8).places.find(({ style }) => style === 'reggaeton')).toEqual({
      ...{ style: 'reggaeton', state: 'none', isLocked: false },
    });
    // The demo shows only what it has.
    const demo = { ...stockOf(everything), hidesMissing: true };
    const { places } = describeJam(state, demo, at(state, 8));
    expect(places.map(({ style }) => style)).toEqual(styles);
  });
});

describe('the card of what comes next', () => {
  const songOf = (id: SoundId | undefined) => pack.loops.get(id ?? '')?.song ?? null;

  it('has the song of every part, and when it comes', () => {
    const { next } = pads(jam(), 41);
    expect(next).toMatchObject({ style: 'metal', state: 'ready', inBars: 30, mine: false });
    expect(next.parts.map(({ part }) => part)).toEqual([...PARTS]);
    expect(next.parts.map(({ song }) => song)).toEqual([
      ...[metal.kick, metal.hats, metal.perc].map(([id]) => songOf(id)),
      partOf(metal.beds[0], 'band').song,
      ...[metal.riff, metal.voice].map(([id]) => songOf(id)),
    ]);
  });

  it('says whose a guest is, and what it does without', () => {
    const guest = loopsOf(ROCK, 'voice')[0]!;
    const hand: Hand = { ...metal, voice: [guest.id], perc: [] };
    const { parts } = pads(jam({ next: upNext(METAL, hand, 160) }), 40).next;
    const partIn = (name: PartView['part']) => parts.find(({ part }) => part === name);
    expect(partIn('voice')).toMatchObject({ song: guest.song, style: 'rock' });
    expect(partIn('riff')).toMatchObject({ style: 'metal' });
    // It could have one, so the cell can be tapped.
    expect(partIn('perc')).toEqual({ part: 'perc', song: null, style: null, canSwap: true });
  });

  it('is about the one after it as soon as the next one is mixed in', () => {
    const coming = chapter({
      ...{ number: 1, ...METAL, hand: metal, way: 'carry', from: 160, turn: [160, 192] },
      tapped: true,
    });
    const state = jam({ chapters: [opening, coming], next: upNext(CUMBIA, cumbia, 400) });
    expect(pads(state, 158).next).toMatchObject({ style: 'metal', inBars: 1, mine: true });
    expect(pads(state, 160).next).toMatchObject({ style: 'cumbia', inBars: 60, mine: false });
  });

  it('says when a file is still on its way, but waits for none that is gone', () => {
    const [voice] = metal.voice;
    const cardOf = (ready: typeof everything, atHand: typeof everything) =>
      describeJam(jam(), stockOf(ready, atHand), at(jam(), 40)).next.state;
    expect(cardOf(without(voice!), everything)).toBe('loading');
    expect(cardOf(without(voice!), without(voice!))).toBe('ready');
    const [kick] = openingOf(pack, metal);
    expect(cardOf(without(kick!), without(kick!))).toBe('loading');
  });
});

describe('Loop', () => {
  it('says how many rounds are left of what plays, and that the most lets go', () => {
    const looped = (rounds: number, number = 0) =>
      jam({ again: { number, rounds }, next: upNext(METAL, metal, 32 + 128 * rounds) });
    expect(pads(jam(), 8).again).toEqual({ rounds: 0, isMost: false, canTap: true });
    expect(pads(looped(2), 8).again).toEqual({ rounds: 2, isMost: false, canTap: true });
    expect(pads(looped(2), 200).again).toMatchObject({ rounds: 1 });
    expect(pads(looped(4), 8).again).toEqual({ rounds: 4, isMost: true, canTap: true });
    // It was about one that is over.
    expect(pads(looped(2, 7), 8).again).toMatchObject({ rounds: 0 });
  });
});

describe('the grid', () => {
  it('has the loops of the variation first, layer by layer, and then others that fit', () => {
    const { hand } = pads(jam({ clips: [...band(rock, 0, 16), ...band(rock, 32)] }), 8);
    expect(hand.map(({ layer }) => layer)).toEqual([...PAD_LAYERS]);
    const [kick, , hats, , , chords] = hand;
    const soundsIn = (row: typeof kick) => row!.loops.map(({ sound }) => sound);
    expect(soundsIn(kick)[0]).toBe(rock.kick[0]);
    expect(soundsIn(kick)).toHaveLength(7);
    expect(soundsIn(hats).slice(0, 2)).toEqual(rock.hats);
    expect(soundsIn(chords).slice(0, 2)).toEqual(rock.beds.map((bed) => partOf(bed, 'band').id));
    expect(hats!.loops.map(({ state }) => state)).toEqual(['leaving', ...Array(7).fill('out')]);
    expect(kick!.loops[0]).toMatchObject({ style: 'rock', song: songOf(rock.kick[0]!) });
  });
  const songOf = (id: SoundId) => pack.loops.get(id)!.song;

  it('is worked out only when somebody reads it, and only once', () => {
    let looks = 0;
    class Watched extends Set<SoundId> {
      override has(id: SoundId) {
        looks++;
        return super.has(id);
      }
    }
    const view = describeJam(jam(), stockOf(everything, new Watched(everything)), at(jam(), 8));
    const untilRead = looks;
    const { hand } = view;
    expect(looks).toBeGreaterThan(untilRead);
    const once = looks;
    expect(view.hand).toBe(hand);
    expect(looks).toBe(once);
  });
});

describe('a tap at any moment of an evening', () => {
  const random = seededRandom(12);
  const evenings = Array.from({ length: 6 }, (_, i) => {
    const evening = new FakeEvening({ pack, seed: 40 + i, nights: [] });
    evening.start();
    return evening;
  });
  const viewOf = ({ state, nowFrame, ready, atHand }: FakeEvening) =>
    describeJam(state, { ...stockOf(ready), atHand }, nowFrame);
  /** So many moments, each after some random taps. */
  const moments = (count: number) =>
    Array.from({ length: count }, (_, i) => {
      const evening = evenings[i % evenings.length]!.goOn(20 * random());
      for (; random() < 0.4; evening.goOn(random())) evening.tap(anyTap(evening.state, random));
      evening.happens({ type: 'tick' });
      return evening.fork();
    });
  /** Whether a tap puts something in. */
  const isAnswered = (evening: FakeEvening, tap: Tap) => {
    const other = evening.fork();
    const { holds } = other.state;
    other.happens({ type: 'tap', tap });
    return other.state.holds.some((hold) => hold.sound !== null && !holds.includes(hold));
  };

  type Tapped = readonly (readonly [Tap, PadState])[];
  const layersOf = ({ layers }: JamView): Tapped =>
    layers.map(({ layer, state }) => [{ type: 'layer', layer }, state]);
  const loopsOf = ({ hand }: JamView): Tapped =>
    hand.flatMap(({ loops }) =>
      loops.map(({ sound, state }) => [{ type: 'loop', sound }, state] as const),
    );
  it.each([
    ['layer', layersOf, { out: 500, none: 0 }, 1],
    // The grid has about 60 loops at each moment. Nearly all of them can come in, so a part of those is enough.
    ['loop', loopsOf, { out: 1000, none: 10 }, 0.2],
  ] as const)('does something exactly where a silent %s says so', (_, tapsOf, least, share) => {
    const seen = { out: 0, none: 0 };
    for (const evening of moments(400))
      for (const [tap, state] of tapsOf(viewOf(evening))) {
        if (state !== 'none' && (state !== 'out' || random() > share)) continue;
        seen[state]++;
        expect(isAnswered(evening, tap), `${JSON.stringify(tap)} is ${state}`).toBe(
          state === 'out',
        );
      }
    expect(seen.none).toBeGreaterThanOrEqual(least.none);
    expect(seen.out).toBeGreaterThan(least.out);
  });

  it('shows a guest or a drop at once', () => {
    const count = { guest: 0, drop: 0 };
    for (const evening of moments(300))
      for (const type of ['guest', 'drop'] as const) {
        const other = evening.fork();
        const what = (view: JamView) => (type === 'guest' ? view.guest : view.dropInBars);
        if (what(viewOf(other)) !== null) continue;
        other.happens({ type: 'tap', tap: { type } });
        if (!other.state.asked.some(({ tap }) => tap.type === type)) continue;
        expect(what(viewOf(other))).not.toBeNull();
        count[type]++;
      }
    expect(count.guest).toBeGreaterThan(100);
    expect(count.drop).toBeGreaterThan(100);
  });

  it('counts down to a drop from the tap on, up to the beat on which it lands', () => {
    const count = { drop: 0, atOnce: 0 };
    for (const evening of moments(200)) {
      if (viewOf(evening).dropInBars !== null) continue;
      const { beat } = momentAt(evening.state, evening.nowFrame);
      evening.tap({ type: 'drop' });
      const { state } = evening;
      const drop = phrasesOf(state).find(({ kind, from }) => kind === 'break' && from >= beat)!;
      const left = () => endOf(drop) - beatOf(state.tempo, evening.nowFrame);
      for (; left() > 1e-6; evening.goOn(0.2, 0.2))
        expect(viewOf(evening).dropInBars).toBe(Math.ceil(left() / 4 - 1e-6));
      count.drop++;
      if (drop.from === beat) count.atOnce++;
    }
    expect(count.drop).toBeGreaterThan(100);
    // Tapped in the last beat before the line on which it begins.
    expect(count.atOnce).toBeGreaterThan(20);
  });

  it('shows on the card what the listener chose there, and can do what it offers', () => {
    const count = { swap: 0, no: 0 };
    for (const evening of moments(200)) {
      const { parts } = viewOf(evening).next;
      for (const { part, canSwap, song } of parts) {
        const other = evening.fork();
        const { beat } = momentAt(other.state, other.nowFrame);
        const before = nextVariation(other.state, beat);
        other.tap({ type: 'swap', part });
        const { hand } = nextVariation(other.state, beat);
        expect(soundOf(pack, hand, part) !== soundOf(pack, before.hand, part)).toBe(canSwap);
        count[canSwap ? 'swap' : 'no']++;
        if (!canSwap || beat !== momentAt(other.state, other.nowFrame).beat) continue;
        const { next } = viewOf(other);
        const shown = next.parts.find((each) => each.part === part)!;
        expect(next.mine).toBe(true);
        expect(shown.song).not.toBe(song);
        expect(shown.song).toBe(pack.loops.get(soundOf(pack, hand, part)!)!.song);
        expect(soundsOf(pack, hand)).toContain(soundOf(pack, hand, part));
      }
    }
    expect(count.swap).toBeGreaterThan(500);
  });

  it('counts a guest in, and then says that it is there', () => {
    let count = 0;
    for (const evening of moments(60)) {
      if (viewOf(evening).guest) continue;
      evening.happens({ type: 'tap', tap: { type: 'guest' } });
      const from = evening.state.asked.find(({ tap }) => tap.type === 'guest')?.from;
      if (from === undefined) continue;
      const { tempo } = evening.state;
      while (beatOf(tempo, evening.nowFrame) < from + 6) {
        const guest = viewOf(evening).guest!;
        if (guest.state === 'coming') expect(guest.inBeats).toBeGreaterThan(0);
        expect(guest.state).toBe(beatOf(tempo, evening.nowFrame) < from ? 'coming' : 'in');
        evening.goOn(0.25, 0.25);
      }
      count++;
    }
    expect(count).toBeGreaterThan(30);
  });

  it('brings a bass back whose bed has gone, where its loop looks silent', () => {
    let count = 0;
    for (const evening of moments(300)) {
      const { beds } = chapterAt(evening.state, beatOf(evening.state.tempo, evening.nowFrame)).hand;
      const [mine, other] = beds.map((bed) => bedOf(pack, bed));
      const stateOf = (sound: SoundId) =>
        viewOf(evening)
          .hand.flatMap(({ loops }) => loops)
          .find((loop) => loop.sound === sound)?.state;
      const isTapped = (sound: SoundId) => {
        if (stateOf(sound) !== 'out') return false;
        evening.happens({ type: 'tap', tap: { type: 'loop', sound } });
        evening.goOn(4, 1);
        return stateOf(sound) === 'in';
      };
      // The band of the other bed brings its own bass along.
      if (!isTapped(mine!.bass) || !isTapped(other!.band) || stateOf(mine!.bass) !== 'out')
        continue;
      expect(isAnswered(evening, { type: 'loop', sound: mine!.bass })).toBe(true);
      count++;
    }
    expect(count).toBeGreaterThan(5);
  });

  it('brings a held bass back that is silent in a change of tempo, where its pad says so', () => {
    let count = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const evening = new FakeEvening({ pack, seed, nights: [] });
      evening.start();
      const beat = () => beatOf(evening.state.tempo, evening.nowFrame);
      const tap = (name: PadLayer) =>
        evening.happens({ type: 'tap', tap: { type: 'layer', layer: name } });
      const isSilent = (name: PadLayer) =>
        ['out', 'none'].includes(viewOf(evening).layers.find((view) => view.layer === name)!.state);
      const hinge = () =>
        phrasesOf(evening.state).find(({ kind, from }) => kind === 'hinge' && from > beat());
      while (evening.nowS < 900 && !hinge()) evening.goOn(1, 1);
      if (!hinge()) continue;
      const { from } = hinge()!;
      if (!isSilent('bass')) tap('bass');
      tap('bass');
      if (!isSilent('band')) tap('band');
      while (beat() < from + 0.5) evening.goOn(0.25, 0.25);
      if (viewOf(evening).layers.find((view) => view.layer === 'bass')!.state !== 'out') continue;
      expect(isAnswered(evening, { type: 'layer', layer: 'bass' })).toBe(true);
      count++;
    }
    expect(count).toBeGreaterThan(3);
  });

  it('never finds a loop twice in the grid, also with few loops at hand', () => {
    const [bed] = rock.beds;
    const view = pads(jam({ chapters: [{ ...opening, hand: { ...rock, beds: [bed, bed] } }] }), 8);
    for (const { layer, loops } of view.hand) {
      const sounds = loops.map(({ sound }) => sound);
      expect(new Set(sounds).size, layer).toBe(sounds.length);
    }
  });
});

describe('the tempo of what comes next', () => {
  const newBpm = (state: JamState, beat: Beat) => pads(state, beat).next.newBpm;
  const slowRock = { style: 'rock', room: 'house' } as const;

  it('is told while it is another one, also inside a genre', () => {
    expect(newBpm(jam(), 8)).toBeNull();
    expect(newBpm(jam({ next: upNext(CUMBIA, cumbia, 160) }), 8)).toBe(104);
    expect(newBpm(jam({ next: upNext(slowRock, rock, 160) }), 8)).toBe(125);
    expect(newBpm(jam({ next: upNext({ ...METAL, room: 'rush' }, metal, 160) }), 8)).toBe(156);
    expect(newBpm(jam({ next: upNext({ ...METAL, room: 'dembow' }, metal, 160) }), 8)).toBe(94);
  });

  it('is told of the one that the card shows, also while two are joined', () => {
    const hinge = chapter({
      ...{ ...CUMBIA, hand: cumbia, number: 1, way: 'hinge', from: 160, turn: [152, 160] },
    });
    const state = jam({
      chapters: [opening, hinge],
      tempo: [...FAST, { beat: 160, frame: frameOf(FAST, 160), room: 'slow' }],
      next: upNext(ROCK, rock, 400),
    });
    for (const beat of [8, 140, 150]) expect(newBpm(state, beat), `${beat}`).toBe(104);
    // From the first beat of the hinge on the card shows the one after it, which goes back.
    for (const beat of [153, 160, 300]) expect(newBpm(state, beat), `${beat}`).toBe(139);
    expect(newBpm({ ...state, next: upNext(CUMBIA, cumbia, 400) }, 170)).toBeNull();
  });
});

describe('before the start', () => {
  const before = () => new FakeEvening({ pack, seed: 5, nights: [], locked: ['cumbia', 'house'] });
  const viewOf = ({ state }: FakeEvening, ready = everything) =>
    describeBeforeStart(state, stockOf(ready));

  it('shows the genres, what opens, and nothing that sounds', () => {
    const evening = before();
    const { style, hand } = evening.state.next;
    const view = viewOf(evening);
    const states = Object.fromEntries(view.places.map(({ style, state }) => [style, state]));
    expect(states).toMatchObject({ rock: 'away', [style]: 'next' });
    expect(view.places.filter(({ isLocked }) => isLocked).map(({ style }) => style)).toEqual([
      ...['house', 'cumbia'],
    ]);
    expect(view.next).toMatchObject({ style, state: 'ready', inBars: null, mine: false });
    // Nothing plays yet that it could differ from.
    expect(view.next).toMatchObject({ canGoOn: true, canGoBack: false, newBpm: null });
    expect(viewOf(evening, without(hand.kick[0]!)).next.state).toBe('loading');
    expect(view).toMatchObject({ guest: null, dropInBars: null, hand: [], report: REPORT });
    expect(view.layers.map(({ state }) => state)).toEqual(Array(8).fill('out'));
  });

  it('shows another opening after a tap, and the way back', () => {
    const evening = before();
    evening.tap({ type: 'browse', step: 1 });
    expect(viewOf(evening).next).toMatchObject({ canGoBack: true, mine: true });
  });
});
