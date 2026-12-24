import { describe, expect, it } from 'vitest';
import { fakePack } from '../core/jam/fake-pack.ts';
import type { Chapter, Hand, JamState, NextChapter, Phrase, PhraseKind } from '../core/jam/jam.ts';
import { STYLES, type Loop, type PadLayer, type SoundId, type StyleId } from '../core/jam/loops.ts';
import { frameOf, type Beat, type Clip, type Stretch } from '../core/jam/score.ts';
import { describeBeforeStart, describeJam, describeJamMoment } from './describe-jam.ts';

const pack = fakePack();
const REPORT = { late: 0, longestWaitS: 1, bytes: 84e6 };
const loopsOf = (style: StyleId, layer: PadLayer): Loop[] =>
  [...pack.loops.values()].filter((loop) => loop.style === style && loop.layer === layer);
const idsOf = (loops: readonly Loop[]) => loops.map(({ id }) => id);

/** Two beds, two of drums and shakers, and the voices and riffs that fit the first bed. */
function handOf(style: StyleId): Hand {
  const beds = loopsOf(style, 'band').map(({ bed }) => bed!);
  const fitting = (layer: PadLayer) => {
    const [first] = loopsOf(style, layer).filter(({ over }) => over.includes(beds[0]!));
    const other = loopsOf(style, layer).find(
      ({ over }) => !over.includes(beds[0]!) && !over.includes(beds[1]!),
    );
    return idsOf([first!, ...(other ? [other] : [])]);
  };
  return {
    beds: [beds[0]!, beds[1]!],
    drums: idsOf(loopsOf(style, 'drums').slice(0, 2)),
    shakers: idsOf(loopsOf(style, 'shakers').slice(0, 2)),
    riffs: fitting('riff'),
    voices: fitting('voice'),
  };
}
const partOf = (bed: string, layer: 'bass' | 'band') =>
  [...pack.loops.values()].find((loop) => loop.bed === bed && loop.layer === layer)!;

const rock = handOf('rock');
const metal = handOf('metal');
const cumbia = handOf('cumbia');

const phrases = (from: Beat, ...kinds: PhraseKind[]): Phrase[] =>
  kinds.map((kind, i) => ({ kind, from: from + 32 * i, beats: 32, halves: [], ending: 'none' }));
const chapter = (change: Partial<Chapter> & Pick<Chapter, 'style' | 'hand'>): Chapter => ({
  ...{ number: 0, way: 'open', from: 0, turn: [0, 0], tapped: false },
  phrases: phrases(change.from ?? 0, 'open', 'groove', 'break', 'peak', 'groove'),
  ...change,
});
const clip = (layer: Clip['layer'], sound: SoundId, from: Beat, to: Beat | null = null): Clip => ({
  ...{ layer, sound, from, to },
  anchor: Math.floor(from / 32) * 32,
});
const band = (hand: Hand, from: Beat, to: Beat | null = null): Clip[] => [
  clip('drums', hand.drums[0]!, from, to),
  clip('shakers', hand.shakers[0]!, from, to),
  clip('bass', partOf(hand.beds[0], 'bass').id, from, to),
  clip('band', partOf(hand.beds[0], 'band').id, from, to),
];

/** The first beat is heard after one second, in the fast room. */
const FAST: readonly Stretch[] = [{ beat: 0, frame: 48_000, room: 'fast' }];
const opening = chapter({ style: 'rock', hand: rock });
const upNext = (style: StyleId, hand: Hand, from: Beat): NextChapter => ({
  ...{ style, hand, from, way: null, tapped: false },
});
const jam = (change: Partial<JamState> = {}): JamState => ({
  ...{ pack, seed: 1, nights: [], taps: 0, tempo: FAST, holds: [], gestures: [], writtenTo: 64 },
  chapters: [opening],
  next: upNext('metal', metal, 160),
  places: new Map<StyleId, Hand>([
    ['rock', rock],
    ['metal', metal],
    ['cumbia', cumbia],
  ]),
  ...{ waiting: [], asked: [], lines: [] },
  clips: band(rock, 0),
  ...change,
});
const everything = new Set([...pack.loops.keys(), ...pack.effects.keys()]);
const at = (state: JamState, beat: Beat) => frameOf(state.tempo, beat);
const moment = (state: JamState, beat: Beat, ready = everything) =>
  describeJamMoment(state, ready, at(state, beat));
const pads = (state: JamState, beat: Beat, ready = everything) =>
  describeJam(state, { ready, report: REPORT }, at(state, beat));
const layer = (state: JamState, beat: Beat, name: PadLayer, ready = everything) =>
  pads(state, beat, ready).layers.find((view) => view.layer === name)!;

describe('a chapter', () => {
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
    const voice = pack.loops.get(rock.voices[0]!)!;
    const bed = partOf(rock.beds[0], 'band');
    const drums = pack.loops.get(rock.drums[0]!)!;
    const songs = (state: JamState, beat: Beat) => moment(state, beat).live!.track.artist!;
    const singing = jam({ clips: [...band(rock, 0), clip('voice', voice.id, 32, 64)] });
    const named = (...loops: Loop[]) => [...new Set(loops.map(({ song }) => song))].join(', ');
    expect(songs(singing, 40)).toBe(named(voice, bed, drums));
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
    expect(moment(jam(), 63).message).toBeNull();
    expect(moment(jam(), 80).message).toBe('Drop in 4 bars');
    expect(moment(jam(), 93).message).toBe('Drop in 1 bar');
    expect(pads(jam(), 80).dropInBars).toBe(4);
    expect(pads(jam(), 97).dropInBars).toBeNull();
  });

  it('is not ready to change until the opening of the next one is decoded', () => {
    const [drums] = metal.drums;
    const ready = new Set([...everything].filter((id) => id !== drums));
    expect(moment(jam(), 40, ready)).toMatchObject({ canMixNext: false, next: { ready: false } });
  });
});

describe('a change of style', () => {
  const carry = chapter({
    ...{ number: 1, style: 'metal', hand: metal, way: 'carry', from: 160, turn: [160, 192] },
  });
  const changing = jam({ chapters: [opening, carry], next: upNext('rock', rock, 400) });

  it('is announced 4 bars before', () => {
    expect(moment(changing, 143)).toMatchObject({ phase: 'CRUISING', message: null, mix: null });
    expect(moment(changing, 150)).toMatchObject({
      phase: 'PHASE_LOCKING',
      message: 'Metal in 3 bars',
      canMixNext: false,
      next: { track: { id: 'jam-1', title: 'Metal' }, ready: true, beat: -10 },
      mix: { share: 0, lengthS: expect.closeTo(32 * 0.432, 6) },
    });
    expect(moment(changing, 159).message).toBe('Metal in 1 bar');
  });

  it('shows both styles while they are mixed, and then only the new one', () => {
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
    ['now', 'Handing over'],
    ['drop', 'Dropping'],
    ['cut', 'Dropping'],
    ['hinge', 'Echoing out'],
  ] as const)('by %s has its own words', (way, words) => {
    const state = { ...changing, chapters: [opening, { ...carry, way }] };
    expect(moment(state, 170).message).toBe(words);
  });

  it('to the other tempo counts in with the old beat and goes on with the new one', () => {
    const slow: Stretch = { beat: 160, frame: frameOf(FAST, 160), room: 'slow' };
    const hinge = chapter({
      ...{ number: 1, style: 'cumbia', hand: cumbia, way: 'hinge', from: 160, turn: [152, 160] },
    });
    const state = jam({
      chapters: [opening, hinge],
      tempo: [...FAST, slow],
      next: upNext('rock', rock, 400),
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
  const voice = rock.voices[0]!;

  it('show what sounds, whose it is and what is silent', () => {
    const { layers } = pads(jam(), 8);
    expect(layers.map(({ layer }) => layer)).toEqual([
      ...['drums', 'shakers', 'bass', 'band', 'riff', 'voice'],
    ]);
    expect(layers[0]).toEqual({
      ...{ layer: 'drums', state: 'in', style: 'rock', inBeats: null, mine: false },
      song: pack.loops.get(rock.drums[0]!)!.song,
    });
    expect(layers[5]).toMatchObject({ state: 'out', style: null, song: null, inBeats: null });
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
    expect(layer(state, 60, 'drums')).toMatchObject({ state: 'leaving', inBeats: 4 });
  });

  it('do not call it leaving when another loop follows, or the same one after a rest', () => {
    const [first, second] = rock.drums;
    const swap = jam({ clips: [clip('drums', first!, 0, 32), clip('drums', second!, 32)] });
    expect(layer(swap, 28, 'drums')).toMatchObject({ state: 'in', inBeats: 4 });
    const rest = jam({ clips: [clip('drums', first!, 0, 30), clip('drums', first!, 32)] });
    expect(layer(rest, 28, 'drums')).toMatchObject({ state: 'in', inBeats: null });
    expect(layer(rest, 30, 'drums')).toMatchObject({ state: 'coming', inBeats: 2 });
  });

  it('show what the listener holds, and what is still on its way', () => {
    const state = jam({
      holds: [{ layer: 'bass', sound: null, until: 100 }],
      waiting: [{ tap: { type: 'loop', sound: voice }, sounds: [voice] }],
      clips: band(rock, 0).filter((each) => each.layer !== 'bass'),
    });
    const ready = new Set([...everything].filter((id) => id !== voice));
    expect(layer(state, 40, 'bass')).toMatchObject({ state: 'out', mine: true });
    expect(layer(state, 40, 'voice', ready)).toMatchObject({ state: 'loading', style: 'rock' });
    const tapped = jam({ waiting: [{ tap: { type: 'layer', layer: 'riff' }, sounds: [voice] }] });
    expect(layer(tapped, 8, 'riff', ready).state).toBe('loading');
    expect(layer(state, 101, 'bass').mine).toBe(false);
  });

  it('say when the hand has nothing that fits', () => {
    const misfit = loopsOf('rock', 'voice').find(({ over }) => !over.includes(rock.beds[0]))!;
    const hand: Hand = { ...rock, voices: [misfit.id] };
    const state = jam({ chapters: [{ ...opening, hand }] });
    expect(layer(state, 8, 'voice').state).toBe('none');
    expect(layer(state, 8, 'riff').state).toBe('out');
  });

  it('tell of a guest from another style, up to the end of the phrase if nobody says when it goes', () => {
    const guest = loopsOf('metal', 'voice')[0]!.id;
    const state = jam({ clips: [...band(rock, 0), clip('voice', guest, 32, 64)] });
    expect(pads(state, 20).guest).toBeNull();
    expect(pads(state, 41).guest).toEqual({ style: 'metal', barsLeft: 6 });
    const open = jam({ clips: [...band(rock, 0), clip('voice', guest, 32)] });
    expect(pads(open, 41).guest).toEqual({ style: 'metal', barsLeft: 6 });
    expect(pads(jam({ clips: [clip('voice', voice, 0)] }), 8).guest).toBeNull();
  });
});

describe('the pads of the styles', () => {
  const states = (state: JamState, beat: Beat) =>
    Object.fromEntries(pads(state, beat).places.map(({ style, state }) => [style, state]));

  it('show where the DJ is and where it goes next, all of them in their order', () => {
    expect(pads(jam(), 8).places.map(({ style }) => style)).toEqual([...STYLES]);
    expect(states(jam(), 8)).toMatchObject({ rock: 'here', metal: 'next', cumbia: 'away' });
  });

  it('show a style that was tapped or is being mixed in', () => {
    const coming = chapter({
      ...{ number: 1, style: 'metal', hand: metal, way: 'carry', from: 160, turn: [160, 192] },
    });
    const planned = jam({ chapters: [opening, coming], next: upNext('cumbia', cumbia, 400) });
    expect(states(planned, 100).metal).toBe('next');
    expect(states(planned, 150).metal).toBe('coming');
    expect(states(planned, 170)).toMatchObject({ rock: 'here', metal: 'coming' });
    expect(states(planned, 192)).toMatchObject({ rock: 'away', metal: 'here', cumbia: 'next' });
    const tapped = jam({ chapters: [opening, { ...coming, tapped: true }] });
    expect(states(tapped, 100).metal).toBe('coming');
    const isMine = (state: JamState) =>
      pads(state, 150)
        .places.filter(({ mine }) => mine)
        .map(({ style }) => style);
    expect(isMine(planned)).toEqual([]);
    expect(isMine(tapped)).toEqual(['metal']);
  });

  it('say which one waits for its first loops', () => {
    const tap = { type: 'style', style: 'cumbia' } as const;
    const state = jam({ waiting: [{ tap, sounds: cumbia.drums }] });
    expect(states(state, 8)).toMatchObject({ cumbia: 'loading', metal: 'next' });
  });

  it('say which one the pack has too little of', () => {
    const styles = pack.styles.filter((style) => style !== 'reggaeton');
    expect(states(jam({ pack: { ...pack, styles } }), 8).reggaeton).toBe('none');
  });
});

describe('the grid', () => {
  it('has the loops of the chapter, layer by layer', () => {
    const { hand } = pads(jam({ clips: [...band(rock, 0, 16), ...band(rock, 32)] }), 8);
    expect(hand.map(({ layer }) => layer)).toEqual([
      ...['drums', 'shakers', 'bass', 'band', 'riff', 'voice'],
    ]);
    expect(hand[0]!.loops.map(({ sound }) => sound)).toEqual(rock.drums);
    expect(hand[3]!.loops.map(({ sound }) => sound)).toEqual(
      rock.beds.map((bed) => partOf(bed, 'band').id),
    );
    expect(hand[0]!.loops.map(({ state }) => state)).toEqual(['leaving', 'out']);
    // The second voice fits neither bed.
    expect(hand[5]!.loops.map(({ state }) => state)).toEqual(['out', 'none']);
    expect(hand[0]!.loops[0]).toMatchObject({
      style: 'rock',
      song: pack.loops.get(rock.drums[0]!)!.song,
    });
  });
});

describe('before the start', () => {
  it('shows the styles, and which one was picked', () => {
    const view = describeBeforeStart(pack, 'cumbia', REPORT);
    const states = Object.fromEntries(view.places.map(({ style, state }) => [style, state]));
    expect(states).toMatchObject({ rock: 'away', cumbia: 'coming' });
    expect(view).toMatchObject({ guest: null, dropInBars: null, hand: [], report: REPORT });
    expect(view.layers.map(({ state }) => state)).toEqual(Array(6).fill('out'));
  });
});
