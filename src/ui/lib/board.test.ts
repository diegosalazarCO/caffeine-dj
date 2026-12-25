import { describe, expect, it } from 'vitest';
import type {
  JamView,
  LayerView,
  NextView,
  PadState,
  PartView,
  PlaceView,
} from '../../app/jam-view.ts';
import { PAD_LAYERS, PARTS, STYLES, type PadLayer, type StyleId } from '../../core/jam/loops.ts';
import {
  againLook,
  asleep,
  cardLook,
  dropLook,
  genresHeld,
  guestLook,
  layerLook,
  loopLook,
  mayPlay,
  placeLooks,
} from './board.ts';
import { STYLE_TILES } from './styles.ts';

const layer = (state: PadState, more: Partial<LayerView> = {}): LayerView => ({
  ...{ layer: 'kick', state, style: 'rock', song: 'Paper Lantern', inBeats: null, mine: false },
  ...more,
});
const silent = (one: PadLayer) => layer('out', { layer: one, style: null, song: null });
const places = (locked: readonly StyleId[] = [], more: Partial<PlaceView> = {}): PlaceView[] =>
  STYLES.map((style) => ({
    ...{ style, state: style === 'rock' ? 'here' : 'away', isLocked: locked.includes(style) },
    ...(style === 'metal' && more),
  }));
const part = (more: Partial<PartView> = {}): PartView => ({
  ...{ part: 'drums', song: 'Velvet Orchard', style: 'house', canSwap: true },
  ...more,
});
const next = (more: Partial<NextView> = {}): NextView => ({
  ...{ style: 'house', state: 'ready', inBars: 6, newBpm: null },
  ...{ canGoOn: true, canGoBack: false, mine: false },
  parts: PARTS.map((one) => part({ part: one })),
  ...more,
});
const jam = (more: Partial<JamView> = {}): JamView => ({
  layers: PAD_LAYERS.map(silent),
  places: places(),
  next: next(),
  again: { rounds: 0, isMost: false, canTap: true },
  ...{ guest: null, canCallGuest: true, isAwake: true, dropInBars: null, hand: [] },
  report: { late: 0, longestWaitS: 0, bytes: 0 },
  ...more,
});

describe('the pad of a layer', () => {
  it('has the title of its song, and the colour of the style that it comes from', () => {
    expect(layerLook(layer('in'))).toMatchObject({
      ...{ name: 'Kick', word: 'Paper Lantern', tile: STYLE_TILES.rock, lit: 1, count: null },
      ...{ spoken: 'Kick, Paper Lantern, Rock', pressed: true },
    });
  });

  it('counts the last four beats, and is full when the last one is over', () => {
    const looks = [16, 5, 4, 3, 2, 1].map((inBeats) => layerLook(layer('coming', { inBeats })));
    expect(looks.map(({ count }) => count)).toEqual([null, null, 4, 3, 2, 1]);
    // Each is where the colour is at the end of that beat.
    expect(looks.map(({ lit }) => lit)).toEqual([0, 0, 0.25, 0.5, 0.75, 1]);
  });

  it('says when a part comes that has to wait, and names its song for the last four beats', () => {
    const words = [28, 13, 12, 5, 4, 1].map(
      (inBeats) => layerLook(layer('coming', { inBeats, mine: true })).word,
    );
    expect(words).toEqual([
      ...['in 7 bars', 'in 4 bars', 'in 3 bars', 'in 2 bars', 'Paper Lantern', 'Paper Lantern'],
    ]);
  });

  it('runs empty in the same way, and says so', () => {
    const looks = [null, 16, 4, 3, 2, 1].map((inBeats) => layerLook(layer('leaving', { inBeats })));
    expect(looks.map(({ lit }) => lit)).toEqual([1, 1, 0.75, 0.5, 0.25, 0]);
    expect(looks.every(({ word, pressed }) => word === 'out' && !pressed)).toBe(true);
  });

  it('can be pressed in every state but one, and never says anything by colour alone', () => {
    const states = ['in', 'coming', 'leaving', 'loading', 'out', 'none'] as const;
    const looks = states.map((state) =>
      layerLook(layer(state, { inBeats: state === 'coming' ? 12 : null })),
    );
    expect(looks.map(({ canPress }) => canPress)).toEqual([true, true, true, true, true, false]);
    expect(looks.map(({ word }) => word)).toEqual([
      ...['Paper Lantern', 'in 3 bars', 'out', 'loading', 'add', 'none fits'],
    ]);
    expect(new Set(looks.map(({ spoken }) => spoken)).size).toBe(states.length);
  });

  it('has a plug when the listener did it', () => {
    expect(layerLook(layer('out', { mine: true })).plugged).toBe(true);
    expect(layerLook(layer('in')).plugged).toBe(false);
  });
});

describe('the card of what comes next', () => {
  /** As it is read, above the name of the genre. */
  const sentence = (more: Partial<NextView> = {}) => {
    const { lead, when, tempo } = cardLook(next(more));
    return `${lead}${when}${tempo ? `, ${tempo}` : ''}`;
  };

  it('says which genre comes and when, in words that fit one bar too', () => {
    expect(cardLook(next()).tile).toBe(STYLE_TILES.house);
    expect(sentence()).toBe('Next, in 6 bars');
    expect(sentence({ inBars: 1 })).toBe('Next, in 1 bar');
    expect(sentence({ inBars: null })).toBe('Starts with');
  });

  it('says the tempo that comes only where it is another one', () => {
    expect(sentence({ inBars: 3, newBpm: 156 })).toBe('Next, in 3 bars, 156 BPM');
    expect(sentence({ state: 'loading', newBpm: 94 })).toBe('Next, loading, 94 BPM');
    expect(cardLook(next()).tempo).toBeNull();
  });

  it('says that files are on their way, but not before anything plays', () => {
    expect(sentence({ state: 'loading' })).toBe('Next, loading');
    expect(sentence({ state: 'loading', inBars: null })).toBe('Starts with');
    const waits = (inBars: number | null) => cardLook(next({ state: 'loading', inBars })).waits;
    expect([6, null].map(waits)).toEqual([true, false]);
  });

  it('has a song for each part, and names each song once where there is no room for the parts', () => {
    const songs = ['Velvet Orchard', 'Velvet Orchard', 'Paper Lantern', 'Velvet Orchard', null];
    const parts = PARTS.map((one, i) => part({ part: one, song: songs[i] ?? null }));
    const look = cardLook(next({ parts }));
    expect(look.parts.map(({ word }) => word)).toEqual([
      ...['Drums', 'Hats', 'Perc', 'Bass & chords', 'Lead', 'Voice'],
    ]);
    expect(look.songs).toBe('Velvet Orchard, Paper Lantern');
  });

  const partLook = (more: Partial<PartView>) => cardLook(next({ parts: [part(more)] })).parts[0];

  it('offers another song only where there is one', () => {
    expect(partLook({})).toMatchObject({
      ...{ name: 'Velvet Orchard', word: 'Drums', swaps: true, canPress: true, ground: 'pale' },
      spoken: 'Drums, Velvet Orchard, take another song',
    });
    expect(partLook({ canSwap: false })).toMatchObject({
      ...{ swaps: false, canPress: false, spoken: 'Drums, Velvet Orchard' },
    });
  });

  it('says when a part is missing, and whether it can be added', () => {
    const empty = { part: 'riff', song: null, style: null } as const;
    expect(partLook(empty)).toMatchObject({
      ...{ name: 'Tap to add', word: 'Lead', ground: 'blank', tile: null },
      spoken: 'Lead, none, add one',
    });
    expect(partLook({ ...empty, canSwap: false })).toMatchObject({
      ...{ name: 'None', canPress: false, spoken: 'Lead, none' },
    });
  });

  it('gives a guest its own colour and the name of its genre', () => {
    expect(partLook({ part: 'voice', style: 'dembow' })).toMatchObject({
      ...{ word: 'Voice, Dembow', tile: STYLE_TILES.dembow },
      spoken: 'Voice, Velvet Orchard, Dembow, take another song',
    });
  });
});

describe('the genres', () => {
  it('are all in full colour until one is locked in, and then only that one', () => {
    expect(placeLooks(places()).some(({ on, pale }) => on || pale)).toBe(false);
    const looks = placeLooks(places(['house', 'dembow']));
    expect(looks.filter(({ on }) => on).map(({ tile }) => tile.label)).toEqual(['House', 'Dembow']);
    expect(looks.every(({ on, pale }) => on !== pale)).toBe(true);
  });

  it('say which one plays, which one is next and which one has nothing', () => {
    const lookOf = (state: PlaceView['state']) => placeLooks(places([], { state }))[1];
    expect(lookOf('here')).toMatchObject({
      ...{ small: 'playing', here: true, spoken: 'Metal, playing' },
    });
    expect(lookOf('next')).toMatchObject({ small: 'next', here: false, spoken: 'Metal, next' });
    expect(lookOf('away')).toMatchObject({ small: '', none: false, spoken: 'Metal' });
    expect(lookOf('none')).toMatchObject({ small: 'None', none: true, spoken: 'Metal, none' });
  });

  it('can be let go of when they have nothing any more, but not locked in', () => {
    const canPress = (isLocked: boolean) =>
      placeLooks(places([], { state: 'none', isLocked }))[1]!.canPress;
    expect([true, false].map(canPress)).toEqual([true, false]);
  });

  it('light up the button that stands for them, but not those that the pack does not have', () => {
    const lights = (locked: readonly StyleId[], state: PlaceView['state']) =>
      mayPlay(places(locked, { state })).map(({ label }) => label);
    expect(lights([], 'away')).toHaveLength(STYLES.length);
    expect(lights([], 'none')).toHaveLength(STYLES.length - 1);
    expect(lights([], 'none')).not.toContain('Metal');
    expect(lights(['house', 'metal'], 'away')).toEqual(['Metal', 'House']);
    expect(lights(['house', 'metal'], 'none')).toEqual(['House']);
  });

  it('are named in plain words, as long as somebody would read them', () => {
    const words = (...locked: StyleId[]) => genresHeld(places(locked));
    expect(words()).toBe('Every genre');
    expect(words('house')).toBe('Only House');
    expect(words('house', 'dembow')).toBe('House and Dembow');
    expect(words('rock', 'house', 'dembow')).toBe('Rock, House and Dembow');
    expect(words('rock', 'metal', 'house', 'dembow')).toBe('4 genres');
  });
});

describe('the guest', () => {
  const lookOf = (guest: JamView['guest']) => guestLook(jam({ guest }));
  const metal = { style: 'metal', song: 'Velvet Compass' } as const;
  const tile = STYLE_TILES.metal;

  it('has the colour of its own style, from the tap on', () => {
    expect(lookOf({ ...metal, state: 'loading' })).toMatchObject({
      word: 'loading',
      tile,
      waits: true,
    });
    expect(lookOf({ ...metal, state: 'coming', inBeats: 2 })).toMatchObject({
      ...{ word: 'Metal', tile, count: 2, lit: 0.75 },
      spoken: 'Guest, a voice or a lead of another song, Velvet Compass, Metal, coming in',
    });
    expect(lookOf({ ...metal, state: 'in', barsLeft: 6 })).toMatchObject({ word: 'Metal', lit: 1 });
  });

  it('says when it comes, if it has to wait', () => {
    const words = [28, 12, 4].map((inBeats) => lookOf({ ...metal, state: 'coming', inBeats }).word);
    expect(words).toEqual(['in 7 bars', 'in 3 bars', 'Metal']);
  });

  it('has the title of its song where its genre is the one that plays', () => {
    const own = { ...metal, style: 'rock' } as const;
    expect(lookOf({ ...own, state: 'coming', inBeats: 3 }).word).toBe('Velvet Compass');
    expect(lookOf({ ...own, state: 'in', barsLeft: 6 })).toMatchObject({
      ...{ word: 'Velvet Compass', tile: STYLE_TILES.rock },
      spoken: 'Guest, a voice or a lead of another song, Velvet Compass, Rock',
    });
  });

  it('cannot be called when no song fits as one, and says so', () => {
    expect(guestLook(jam({ canCallGuest: false }))).toMatchObject({
      ...{ word: 'none fits', ground: 'blank', tile: null, canPress: false },
      spoken: 'Guest, a voice or a lead of another song, nothing fits now',
    });
    expect(guestLook(jam())).toMatchObject({
      ...{ word: 'add', ground: 'action', canPress: true },
      spoken: 'Guest, a voice or a lead of another song',
    });
  });

  it('can be called while there is none, whatever comes into the layers', () => {
    const layers = [layer('coming', { layer: 'voice', style: 'metal', inBeats: 2 })];
    expect(guestLook(jam({ layers }))).toMatchObject({ word: 'add', lit: 0 });
  });
});

it('says nothing and takes no press before the first part sounds', () => {
  expect(asleep(guestLook(jam()))).toMatchObject({
    ...{ name: 'Guest', word: '', ground: 'blank', canPress: false },
  });
});

it('counts a drop in bars', () => {
  const words = [null, 8, 4, 1].map((dropInBars) => dropLook(jam({ dropInBars })));
  expect(words.map(({ word }) => word)).toEqual(['hit it', 'in 8 bars', 'in 4 bars', 'in 1 bar']);
  expect(words.map(({ lit }) => lit)).toEqual([0, 0, 0.25, 1]);
});

describe('the pad that loops what plays', () => {
  const lookOf = (rounds: number, canTap = true) =>
    againLook(jam({ again: { rounds, isMost: rounds === 4, canTap } }));

  it('says how many rounds are left, and gets fuller with each', () => {
    const looks = [0, 1, 2, 3, 4].map((rounds) => lookOf(rounds));
    expect(looks.map(({ word }) => word)).toEqual(['once more', '×1', '×2', '×3', '×4']);
    expect(looks.map(({ lit }) => lit)).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(looks.map(({ plugged }) => plugged)).toEqual([false, true, true, true, true]);
    expect(looks.every(({ name, canPress }) => name === 'Loop' && canPress)).toBe(true);
  });

  it('says in words what a tap does, and at the most that it lets go', () => {
    expect([0, 1, 2, 4].map((rounds) => lookOf(rounds).spoken)).toEqual([
      'Loop, plays this mix once more',
      'Loop, 1 more round',
      'Loop, 2 more rounds',
      'Loop, 4 more rounds, a tap lets go',
    ]);
  });

  it('cannot be pressed when the next variation is too close, and still says what is left', () => {
    expect(lookOf(0, false)).toMatchObject({
      ...{ word: 'not now', ground: 'blank', lit: 0, canPress: false },
      spoken: 'Loop, plays this mix once more, not now',
    });
    expect(lookOf(1, false)).toMatchObject({ word: '×1', lit: 0.25, canPress: false });
  });
});

it('shows a loop with its song, and names the style only of a guest', () => {
  const row = { layer: 'voice', loops: [] } as const;
  const loop = { sound: 'a', style: 'metal', song: 'Velvet Compass', state: 'out' } as const;
  expect(loopLook(row, loop, 'rock')).toMatchObject({
    ...{ name: 'Velvet Compass', word: 'Metal', lit: 0 },
    spoken: 'Voice, Velvet Compass, Metal, silent',
  });
  expect(loopLook(row, loop, 'metal').word).toBe('');
  expect(loopLook(row, { ...loop, state: 'none' }, 'metal')).toMatchObject({
    ...{ word: 'not now', canPress: false },
  });
});

it('says in a word which loop plays, also of a guest, and never by colour alone', () => {
  const row = { layer: 'voice', loops: [] } as const;
  const states = ['in', 'coming', 'leaving', 'loading', 'out', 'none'] as const;
  const wordsIn = (here: StyleId) =>
    states.map((state) => {
      const loop = { sound: 'a', style: 'metal', song: 'Velvet Compass', state } as const;
      return loopLook(row, loop, here).word;
    });
  expect(wordsIn('metal')).toEqual(['playing', 'coming', 'out', 'loading', '', 'not now']);
  expect(wordsIn('rock')).toEqual(['playing', 'coming', 'out', 'loading', 'Metal', 'not now']);
});
