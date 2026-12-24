// What each pad of the live Remixer shows, in words, colours and numbers. The components only draw it.
import type { HandRow, JamView, LayerView, PlaceView } from '../../app/jam-view.ts';
import { STYLE, type StyleId } from '../../core/jam/loops.ts';
import { asShare } from '../../core/lib/share.ts';
import type { Tile } from './moods.ts';
import { LAYER_NAMES, STYLE_TILES } from './styles.ts';

export interface PadLook {
  readonly name: string;
  /** One small word above the name. Colour never says anything alone. */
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
  /** The DJ goes there by itself. */
  readonly outlined: boolean;
  /** Its file is not there yet. */
  readonly waits: boolean;
  /** For a pad that is on or off. */
  readonly pressed?: boolean;
  readonly canPress: boolean;
}

/** The colour runs through a pad in so many steps. */
const STEPS = 4;
/** Of a button that was pressed, as on Hold to Build. */
const INK: Tile = { label: '', colour: 'var(--ink)', dark: true };

const PLAIN: Omit<PadLook, 'name' | 'spoken'> = {
  ...{ word: '', ground: 'blank', tile: null, lit: 0, count: null },
  ...{ moves: null, plugged: false, outlined: false, waits: false, canPress: true },
};

/** The step that ends on the change is under way while 1 is shown, so the pad is full exactly on the line. */
const filled = (left: number | null): number =>
  asShare(left === null ? 0 : (STEPS + 1 - left) / STEPS);
const counted = (left: number | null) => (left !== null && left <= STEPS ? left : null);

const said = (...parts: readonly (string | null | undefined | false)[]) =>
  parts.filter(Boolean).join(', ');

type Sounding = Pick<LayerView, 'state' | 'style' | 'inBeats'>;

/** What the state of a sound does to its pad. */
function lookOf({ state, style, inBeats }: Sounding): Omit<PadLook, 'name' | 'spoken'> {
  const tile = style && STYLE_TILES[style];
  const word = tile?.label ?? '';
  switch (state) {
    case 'in':
      return { ...PLAIN, tile, lit: 1, word, pressed: true };
    case 'coming':
      return {
        ...{ ...PLAIN, tile, word, pressed: true, moves: 'in' },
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

export function layerLook(view: LayerView): PadLook {
  const name = LAYER_NAMES[view.layer];
  const { style, song, state } = view;
  return {
    ...lookOf(view),
    name,
    spoken: said(name, style && STYLE_TILES[style].label, song, HOW[state]),
    plugged: view.mine,
  };
}

/** While the first parts are loading there is nothing to take out or bring in. Only a style can be chosen. */
export const asleep = ({ name, spoken }: PadLook): PadLook => ({
  ...PLAIN,
  ...{ name, spoken, canPress: false },
});

const WHERE: Readonly<Record<PlaceView['state'], string>> = {
  ...{ here: 'playing', coming: 'coming', next: 'next' },
  ...{ loading: 'loading', away: '', none: 'none' },
};

export function placeLook({ style, state, mine }: PlaceView): PadLook {
  const tile = STYLE_TILES[style];
  const word = WHERE[state];
  const isThere = state === 'here' || state === 'coming';
  return {
    ...{ ...PLAIN, name: tile.label, word, tile, spoken: said(tile.label, word) },
    ground: state === 'none' ? 'blank' : 'pale',
    lit: isThere ? 1 : 0,
    plugged: state === 'coming' && mine,
    outlined: state === 'next' || (state === 'coming' && !mine),
    waits: state === 'loading',
    canPress: state !== 'none',
  };
}

/** A voice or riff of another style. It is on its way as soon as its layer says so. */
export function guestLook({ guest, layers, places }: JamView): PadLook {
  const here = places.find(({ state }) => state === 'here')?.style;
  const coming = layers.find(
    ({ layer, state, style }) =>
      (layer === 'voice' || layer === 'riff') &&
      (state === 'coming' || state === 'loading') &&
      style !== null &&
      style !== here,
  );
  const idle = { ...PLAIN, ground: 'action', word: 'add' } as const;
  const look = guest
    ? { ...PLAIN, tile: STYLE_TILES[guest.style], lit: 1, word: STYLE[guest.style].name }
    : coming
      ? lookOf(coming)
      : idle;
  const from = guest?.style ?? coming?.style;
  return {
    ...look,
    ground: 'action',
    name: 'Guest',
    spoken: said('Guest, a voice of another style', from && STYLE[from].name),
    pressed: undefined,
  };
}

export function dropLook({ dropInBars: bars }: JamView): PadLook {
  const word = bars === null ? 'hit it' : `in ${bars} ${bars === 1 ? 'bar' : 'bars'}`;
  return {
    ...{ ...PLAIN, name: 'Drop', word, ground: 'action', tile: INK },
    lit: bars === null ? 0 : filled(bars),
    spoken: said('Drop, everything goes and comes back at once', bars !== null && word),
  };
}

export const MORE_LOOK: PadLook = {
  ...{ ...PLAIN, name: 'More', word: 'settings', ground: 'action' },
  spoken: 'More: the DJ, the parts and settings',
};

/** What a loop says for itself, where the pad of its layer has other words. */
const WHY: Partial<Record<LayerView['state'], string>> = { coming: 'coming', none: 'not now' };

/** One loop in the grid of the sheet, where its layer stands beside it. Only a guest needs the name of its style. */
export function loopLook(
  { layer }: HandRow,
  { style, song, state }: HandRow['loops'][number],
  here: StyleId | null,
): PadLook {
  const look = lookOf({ state, style, inBeats: null });
  const isSilent = state === 'in' || state === 'out';
  const guest = style === here ? '' : STYLE[style].name;
  return {
    ...look,
    name: song,
    word: isSilent ? guest : (WHY[state] ?? look.word),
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
