import type { Leaving } from '../core/deck.ts';
import type { Preset } from '../core/transition.ts';

/** What a listener chose. Anything can be missing. */
export interface Choices {
  /** Whether the DJ puts the songs in order. */
  readonly mixOrder?: boolean | undefined;
  readonly leaving?: Leaving | undefined;
  readonly preset?: Preset | undefined;
}

const KEY = 'caffeine-dj.choices';
const POSSIBLE: Record<keyof Choices, readonly unknown[]> = {
  mixOrder: [true, false],
  leaving: ['end', 'cooldown'] satisfies Leaving[],
  preset: ['blend', 'sweep', 'glitch'] satisfies Preset[],
};

/** Remembers the listener's choices in this browser. A browser that refuses just forgets them. */
export function createSettings() {
  let saved: string | null = null;
  return {
    load(): Choices {
      const stored = read();
      const names = Object.keys(POSSIBLE) as (keyof Choices)[];
      return Object.fromEntries(
        names
          .filter((name) => POSSIBLE[name].includes(stored[name]))
          .map((name) => [name, stored[name]]),
      );
    },
    /** Cheap to call with every change of the session. */
    save({ mixOrder, leaving, preset }: Choices) {
      const text = JSON.stringify({ mixOrder, leaving, preset });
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

function read(): Record<string, unknown> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}
