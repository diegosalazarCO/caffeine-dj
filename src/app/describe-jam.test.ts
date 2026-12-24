import { describe, expect, it } from 'vitest';
import { chapterAt, phrasesOf } from '../core/jam/course.ts';
import { anyTap, FakeEvening } from '../core/jam/fake-evening.ts';
import { fakePack } from '../core/jam/fake-pack.ts';
import { bedOf } from '../core/jam/hand.ts';
import type {
  Chapter,
  Hand,
  JamState,
  NextChapter,
  Phrase,
  PhraseKind,
  Tap,
} from '../core/jam/jam.ts';
import { STYLES, type Loop, type PadLayer, type SoundId, type StyleId } from '../core/jam/loops.ts';
import { beatOf, frameOf, type Beat, type Clip, type Stretch } from '../core/jam/score.ts';
import { seededRandom } from '../core/lib/random.ts';
import { describeBeforeStart, describeJam, describeJamMoment } from './describe-jam.ts';
import type { JamView } from './jam-view.ts';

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
  ...{ waiting: [], asked: [] },
  lines: [{ from: 0, stack: {}, bed: rock.beds[0], anchor: 0, beatAnchor: 0 }],
  clips: band(rock, 0),
  ...change,
});
const everything = new Set([...pack.loops.keys(), ...pack.effects.keys()]);
const at = (state: JamState, beat: Beat) => frameOf(state.tempo, beat);
const moment = (state: JamState, beat: Beat, ready = everything) =>
  describeJamMoment(state, ready, at(state, beat));
const pads = (state: JamState, beat: Beat, ready = everything) =>
  describeJam(state, { ready, atHand: everything, report: REPORT }, at(state, beat));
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
    expect(pads(state, 15).guest).toBeNull();
    expect(pads(state, 20).guest).toEqual({ style: 'metal', state: 'coming', inBeats: 12 });
    const here = { style: 'metal', state: 'in', barsLeft: 6 };
    expect(pads(state, 41).guest).toEqual(here);
    const open = jam({ clips: [...band(rock, 0), clip('voice', guest, 32)] });
    expect(pads(open, 41).guest).toEqual(here);
    expect(pads(jam({ clips: [clip('voice', voice, 0)] }), 8).guest).toBeNull();
  });

  it('announce no guest that comes with its own style', () => {
    const [own] = metal.voices;
    const coming = chapter({
      ...{ number: 1, style: 'metal', hand: metal, way: 'now', from: 64, turn: [64, 96] },
    });
    const clips = [...band(rock, 0, 64), ...band(metal, 64), clip('voice', own!, 64)];
    const state = jam({ chapters: [opening, coming], clips });
    for (const beat of [50, 63, 70, 100]) expect(pads(state, beat).guest).toBeNull();
    // Before its style begins, it is one.
    const early = jam({ chapters: [opening, coming], clips: [clip('voice', own!, 32, 64)] });
    expect(pads(early, 40).guest).toMatchObject({ style: 'metal', state: 'in' });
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

describe('a tap at any moment of an evening', () => {
  const random = seededRandom(12);
  const evenings = Array.from({ length: 6 }, (_, i) => {
    const evening = new FakeEvening({ pack, seed: 40 + i, nights: [] });
    evening.start();
    return evening;
  });
  const viewOf = ({ state, nowFrame, ready, atHand }: FakeEvening) =>
    describeJam(state, { ready, atHand, report: REPORT }, nowFrame);
  /** So many moments, each after some random taps. */
  const moments = (count: number) =>
    Array.from({ length: count }, (_, i) => {
      const evening = evenings[i % evenings.length]!.goOn(20 * random());
      for (; random() < 0.4; evening.goOn(random()))
        evening.happens({ type: 'tap', tap: anyTap(evening.state, random) });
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

  it('does something exactly where a silent layer or loop says so', () => {
    const seen = { out: 0, none: 0 };
    for (const evening of moments(400)) {
      const { layers, hand } = viewOf(evening);
      const taps = [
        ...layers.map(({ layer, state }) => [{ type: 'layer', layer }, state] as const),
        ...hand.flatMap(({ loops }) =>
          loops.map(({ sound, state }) => [{ type: 'loop', sound }, state] as const),
        ),
      ];
      for (const [tap, state] of taps) {
        if (state !== 'out' && state !== 'none') continue;
        seen[state]++;
        expect(isAnswered(evening, tap), `${JSON.stringify(tap)} is ${state}`).toBe(
          state === 'out',
        );
      }
    }
    expect(seen.none).toBeGreaterThan(100);
    expect(seen.out).toBeGreaterThan(1000);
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
    for (const evening of moments(200)) {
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

describe('before the start', () => {
  it('shows the styles, and which one was picked', () => {
    const view = describeBeforeStart(pack, 'cumbia', REPORT);
    const states = Object.fromEntries(view.places.map(({ style, state }) => [style, state]));
    expect(states).toMatchObject({ rock: 'away', cumbia: 'coming' });
    expect(view).toMatchObject({ guest: null, dropInBars: null, hand: [], report: REPORT });
    expect(view.layers.map(({ state }) => state)).toEqual(Array(6).fill('out'));
  });
});
