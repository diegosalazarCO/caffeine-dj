import type { Leaving } from '../core/deck.ts';
import { STYLES } from '../core/jam/loops.ts';
import { MOODS } from '../core/mood.ts';
import type { Preset } from '../core/style.ts';
import type { Wish } from '../core/wish.ts';

/** What a listener chose. Anything can be missing. */
export interface Choices {
  readonly wish?: Wish;
  /** The DJ in the wish was tapped. Else the app put it there, and the next version may think of another one. */
  readonly hasChosenDj?: boolean;
  readonly leaving?: Leaving;
  readonly preset?: Preset;
  /** The name of the figure behind the player. Only the interface knows which there are. */
  readonly figure?: string;
}

const KEY = 'caffeine-dj.choices';
const LEAVINGS: readonly Leaving[] = ['end', 'cooldown'];
const PRESETS: readonly Preset[] = ['auto', 'blend', 'sweep', 'glitch'];

/** Remembers the listener's choices in this browser. A browser that refuses just forgets them. */
export function createSettings() {
  let saved: string | null = null;
  return {
    /**
     * Leaves out whatever this version of the app does not know, such as a mood that is gone. Only the interface can say
     * that of a figure.
     */
    load(): Choices {
      const { wish, hasChosenDj, leaving, style, preset, figure } = read();
      const { on, aside } = fieldsOf(fieldsOf(wish).section);
      const remixer = fieldsOf(fieldsOf(wish).remixer);
      // Older versions put the Selector in without a tap. Locked genres stay, as only a tap can lock one.
      const isDefault =
        remixer.on === false && hasChosenDj !== true && !listOf(remixer.styles).length;
      return {
        wish: {
          ...picksIn(wish),
          ...(typeof on === 'boolean' && { section: { on, aside: picksIn(aside) } }),
          ...(typeof remixer.on === 'boolean' &&
            !isDefault && {
              remixer: {
                on: remixer.on,
                chosen: stringsIn(remixer.chosen),
                ...(Array.isArray(remixer.styles) && { styles: knownIn(STYLES, remixer.styles) }),
              },
            }),
        },
        ...(hasChosenDj === true && { hasChosenDj }),
        ...only('leaving', LEAVINGS, leaving),
        ...only('preset', PRESETS, style ?? chosenBefore(preset)),
        ...(typeof figure === 'string' && { figure }),
      };
    },
    /** Cheap to call with every change of the session. */
    save({ wish, hasChosenDj, leaving, preset, figure }: Choices) {
      const text = JSON.stringify({ wish, hasChosenDj, leaving, style: preset, figure });
      if (text === saved) return;
      saved = text;
      try {
        localStorage.setItem(KEY, text);
      } catch {
        // Private browsing, or no room left.
      }
    },
  };
}

/**
 * Before there was Auto, the style was saved as `preset`, and for everybody: a Blend may never have been chosen. The
 * others can only come from a tap.
 */
const chosenBefore = (preset: unknown) => (preset === 'blend' ? undefined : preset);

function read(): Fields {
  try {
    return fieldsOf(JSON.parse(localStorage.getItem(KEY) ?? '{}'));
  } catch {
    return {};
  }
}

type Fields = Record<string, unknown>;
const fieldsOf = (value: unknown): Fields => Object(value);
const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
/** Those of `possible` that are in the list, in the order of `possible`. */
const knownIn = <T>(possible: readonly T[], value: unknown): T[] =>
  possible.filter((one) => listOf(value).includes(one));
const stringsIn = (value: unknown) => listOf(value).filter((id) => typeof id === 'string');

function picksIn(value: unknown) {
  const { moods, leftOut } = fieldsOf(value);
  return {
    moods: knownIn(MOODS, moods),
    leftOut: stringsIn(leftOut),
  };
}

function only<Name extends string, T>(name: Name, possible: readonly T[], value: unknown) {
  const known = possible.find((one) => one === value);
  return (known === undefined ? {} : { [name]: known }) as Partial<Record<Name, T>>;
}
