// What the pads of the live Remixer show, in words, colours and numbers. The components only draw it.
import type {
  HandRow,
  JamView,
  LayerView,
  NextView,
  PartView,
  PlaceView,
} from '../../app/jam-view.ts';
import { MOST_ROUNDS } from '../../core/jam/jam.ts';
import { BAR_BEATS, STYLE, type StyleId } from '../../core/jam/loops.ts';
import { asShare } from '../../core/lib/share.ts';
import type { Tile } from './moods.ts';
import { LAYER_NAMES, PART_NAMES, STYLE_TILES } from './styles.ts';

export interface PadLook {
  readonly name: string;
  /** Small, beside the name. Colour never says anything alone. */
  readonly word: string;
  readonly spoken: string;
  /** What is under the colour: nothing sounds, a hint of the colour, or a button that does something by itself. */
  readonly ground: 'blank' | 'pale' | 'action';
  /** Null: there is no colour to show. `INK` for what the listener set going. */
  readonly tile: Tile | null;
  /** How much of the pad the colour covers, from the left. */
  readonly lit: number;
  /** The last beats before a change: 4, 3, 2, 1. */
  readonly count: number | null;
  /** Where the colour is on its way to. It takes a beat for each step. */
  readonly moves: 'in' | 'out' | null;
  /** The listener did this. */
  readonly plugged: boolean;
  /** A press takes another song. */
  readonly swaps: boolean;
  /** Its file is not there yet. */
  readonly waits: boolean;
  /** For a pad that is on or off. */
  readonly pressed?: boolean;
  readonly canPress: boolean;
}

/** The colour runs through a pad in so many steps. */
const STEPS = 4;
/** Of a button that was pressed, as on Hold to Build. */
const INK: Tile = { label: '', colour: 'var(--ink)', inverse: true };

const PLAIN: Omit<PadLook, 'name' | 'spoken'> = {
  ...{ word: '', ground: 'blank', tile: null, lit: 0, count: null },
  ...{ moves: null, plugged: false, swaps: false, waits: false, canPress: true },
};

/** The step that ends on the change is under way while 1 is shown, so the pad is full exactly on the line. */
const filled = (left: number | null): number =>
  asShare(left === null ? 0 : (STEPS + 1 - left) / STEPS);
const counted = (left: number | null) => (left !== null && left <= STEPS ? left : null);

const said = (...parts: readonly (string | null | undefined | false)[]) =>
  parts.filter(Boolean).join(', ');
const bars = (count: number) => `in ${count} ${count === 1 ? 'bar' : 'bars'}`;
const rounds = (count: number) => `${count} more ${count === 1 ? 'round' : 'rounds'}`;

type Sounding = Pick<LayerView, 'state' | 'style' | 'inBeats'>;

/**
 * What the state of a sound does to its pad. `word` is what the pad says while it sounds or is about to. Up to the last beats
 * before it comes, the pad says when instead: one that looks as if it played already gets tapped again, and that takes it out.
 */
function lookOf(
  { state, style, inBeats }: Sounding,
  word: string,
): Omit<PadLook, 'name' | 'spoken'> {
  const tile = style && STYLE_TILES[style];
  switch (state) {
    case 'in':
      return { ...PLAIN, tile, lit: 1, word, pressed: true };
    case 'coming':
      return {
        ...{ ...PLAIN, tile, pressed: true, moves: 'in' },
        word: inBeats !== null && inBeats > STEPS ? bars(Math.ceil(inBeats / BAR_BEATS)) : word,
        ...{ ground: 'pale', lit: filled(inBeats), count: counted(inBeats) },
      };
    case 'leaving':
      return {
        ...{ ...PLAIN, tile, word: 'out', pressed: false, moves: 'out' },
        ...{ lit: 1 - filled(inBeats), count: counted(inBeats) },
      };
    case 'loading':
      return { ...PLAIN, tile, word: 'loading', pressed: true, waits: true };
    case 'none':
      return { ...PLAIN, word: 'none fits', pressed: false, canPress: false };
    case 'out':
      return { ...PLAIN, word: 'add', pressed: false };
  }
}

const HOW: Readonly<Record<LayerView['state'], string | null>> = {
  in: null,
  coming: 'coming in',
  leaving: 'going out',
  loading: 'loading',
  none: 'nothing fits now',
  out: 'silent',
};

/** One part of what plays, with the song it is from. */
export function layerLook(view: LayerView): PadLook {
  const name = LAYER_NAMES[view.layer];
  const { style, song, state } = view;
  return {
    ...lookOf(view, song ?? ''),
    name,
    spoken: said(name, song, style && STYLE_TILES[style].label, HOW[state]),
    plugged: view.mine,
  };
}

/** While the first parts are loading there is nothing to take out or bring in. */
export const asleep = ({ name, spoken }: PadLook): PadLook => ({
  ...PLAIN,
  ...{ name, spoken, canPress: false },
});

/** The genre that plays. */
export const styleHere = (places: readonly PlaceView[]): StyleId | null =>
  places.find(({ state }) => state === 'here')?.style ?? null;

/** A voice or riff of another song. Its genre says more than its title, unless it is the one that plays. */
export function guestLook({ guest, canCallGuest, places }: JamView): PadLook {
  const genre = guest && STYLE[guest.style].name;
  const word = guest?.style === styleHere(places) ? guest?.song : genre;
  const state = guest?.state ?? (canCallGuest ? 'out' : 'none');
  return {
    ...lookOf({ style: null, inBeats: null, ...guest, state }, word ?? ''),
    ground: canCallGuest ? 'action' : 'blank',
    name: 'Guest',
    spoken: said(
      ...['Guest, a voice or a lead of another song', guest?.song, genre],
      state !== 'out' && HOW[state],
    ),
    pressed: undefined,
    canPress: canCallGuest,
  };
}

export function dropLook({ dropInBars }: JamView): PadLook {
  const word = dropInBars === null ? 'hit it' : bars(dropInBars);
  return {
    ...{ ...PLAIN, name: 'Drop', word, ground: 'action', tile: INK },
    lit: dropInBars === null ? 0 : filled(dropInBars),
    spoken: said('Drop, everything goes and comes back at once', dropInBars !== null && word),
  };
}

/** What plays goes on before the next variation comes. The colour covers one step for each round that is left. */
export function againLook({ again }: JamView): PadLook {
  const { rounds: left, isMost, canTap } = again;
  return {
    ...{ ...PLAIN, name: 'Loop', tile: INK, lit: left / MOST_ROUNDS, plugged: left > 0 },
    word: left ? `×${left}` : canTap ? 'once more' : 'not now',
    spoken: said(
      ...['Loop', left ? rounds(left) : 'plays this mix once more'],
      canTap ? isMost && 'a tap lets go' : 'not now',
    ),
    ground: canTap ? 'action' : 'blank',
    canPress: canTap,
  };
}

export const MORE_LOOK: PadLook = {
  ...{ ...PLAIN, name: 'More', word: 'settings', ground: 'action' },
  spoken: 'More: the DJ, the parts and settings',
};

/** What the card says of the next variation as a whole. */
export interface CardLook {
  readonly tile: Tile;
  /** Above the name of the genre, in one sentence: `Next, ` and `in 6 bars`. */
  readonly lead: string;
  readonly when: string;
  /** The end of that sentence, where the DJ goes over to another tempo: `156 BPM`. */
  readonly tempo: string | null;
  readonly waits: boolean;
  /** Its songs, each once. For where the parts have no room. */
  readonly songs: string;
  readonly parts: readonly (PadLook & Pick<PartView, 'part'>)[];
}

export function cardLook({ style, state, inBars, newBpm, parts }: NextView): CardLook {
  // Nothing is late before anything plays.
  const waits = state === 'loading' && inBars !== null;
  return {
    tile: STYLE_TILES[style],
    lead: inBars === null ? '' : 'Next, ',
    when: inBars === null ? 'Starts with' : waits ? 'loading' : bars(inBars),
    tempo: newBpm === null ? null : `${newBpm} BPM`,
    waits,
    songs: [...new Set(parts.flatMap(({ song }) => song ?? []))].join(', '),
    parts: parts.map((view) => ({ part: view.part, ...partLook(view, style) })),
  };
}

/** One part of the next variation. The name of the genre is there only for a guest. */
function partLook({ part, song, style, canSwap }: PartView, next: StyleId): PadLook {
  const name = PART_NAMES[part];
  const genre = style && style !== next && STYLE[style].name;
  return {
    ...PLAIN,
    name: song ?? (canSwap ? 'Tap to add' : 'None'),
    word: genre ? `${name}, ${genre}` : name,
    ground: song === null ? 'blank' : 'pale',
    tile: style && STYLE_TILES[style],
    swaps: canSwap,
    canPress: canSwap,
    spoken: said(name, song ?? 'none', genre, canSwap && (song ? 'take another song' : 'add one')),
  };
}

/** What a loop says for itself, where the pad of its layer has other words. */
const WHY: Partial<Record<LayerView['state'], string>> = {
  ...{ in: 'playing', coming: 'coming', none: 'not now' },
};

/** One loop in the grid of the sheet, where its layer stands beside it. Of the silent ones, a guest names its style. */
export function loopLook(
  { layer }: HandRow,
  { style, song, state }: HandRow['loops'][number],
  here: StyleId | null,
): PadLook {
  const look = lookOf({ state, style, inBeats: null }, '');
  const guest = style === here ? '' : STYLE[style].name;
  return {
    ...look,
    name: song,
    word: state === 'out' ? guest : (WHY[state] ?? look.word),
    ground: state === 'none' ? 'blank' : 'pale',
    tile: STYLE_TILES[style],
    lit: state === 'in' || state === 'leaving' ? 1 : 0,
    moves: null,
    spoken: said(
      LAYER_NAMES[layer],
      song,
      STYLE[style].name,
      state === 'none' ? 'does not fit now' : HOW[state],
    ),
  };
}

/** The pad of a genre, on the grid that is also that of the moods. */
export interface PlaceLook {
  readonly tile: Tile;
  readonly small: string;
  readonly spoken: string;
  readonly on: boolean;
  /** Others are locked in, and this one is not. */
  readonly pale: boolean;
  readonly none: boolean;
  /** It plays now. */
  readonly here: boolean;
  readonly canPress: boolean;
}

const WHERE: Readonly<Record<PlaceView['state'], string>> = {
  ...{ here: 'playing', next: 'next', away: '', none: 'None' },
};

/** One that has nothing can still be let go of. */
export const canLock = ({ state, isLocked }: PlaceView) => isLocked || state !== 'none';

export function placeLooks(places: readonly PlaceView[]): readonly PlaceLook[] {
  const isAnyLocked = places.some(({ isLocked }) => isLocked);
  return places.map((view) => {
    const { style, state, isLocked } = view;
    const tile = STYLE_TILES[style];
    return {
      ...{ tile, small: WHERE[state], spoken: said(tile.label, WHERE[state].toLowerCase()) },
      ...{ on: isLocked, pale: isAnyLocked && !isLocked },
      ...{ none: state === 'none', here: state === 'here', canPress: canLock(view) },
    };
  });
}

/** So many genres need no grid of three rows or four: the demo has only those that it has loops for. */
export const MOST_FEW = 4;
export const isFew = (places: readonly PlaceView[]) => places.length <= MOST_FEW;

/** The colours of those that the DJ may play. */
export function mayPlay(places: readonly PlaceView[]): readonly Tile[] {
  const isAnyLocked = places.some(({ isLocked }) => isLocked);
  return places
    .filter(({ state, isLocked }) => state !== 'none' && (isLocked || !isAnyLocked))
    .map(({ style }) => STYLE_TILES[style]);
}

/** With more names than this nobody reads them, and the pads say it too. */
const MOST_NAMES = 3;

/** What the DJ may play, in plain words. */
export function genresHeld(places: readonly PlaceView[]): string {
  const names = places.filter(({ isLocked }) => isLocked).map(({ style }) => STYLE[style].name);
  if (!names.length) return 'Every genre';
  if (names.length === 1) return `Only ${names[0]}`;
  if (names.length > MOST_NAMES) return `${names.length} genres`;
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}
