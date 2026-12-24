import { STYLES, type SoundId, type StyleId } from '../core/jam/loops.ts';
import type { Night, NightBook } from '../core/jam/ports.ts';

const KEY = 'caffeine-dj.nights';
/** The DJ looks no further back for the order of the styles. */
const MOST_NIGHTS = 10;
/** The loops take much more room, and are forgiven sooner. */
const MOST_WITH_SOUNDS = 3;

/** Remembers in this browser what was played, so that the next evening is another one. */
export function createNights(): NightBook {
  return {
    past: read,
    keep(night) {
      const others = read().filter(({ seed }) => seed !== night.seed);
      const nights = [night, ...others]
        .slice(0, MOST_NIGHTS)
        .map((one, i) => (i < MOST_WITH_SOUNDS ? one : { ...one, sounds: [] }));
      try {
        localStorage.setItem(KEY, JSON.stringify(nights));
      } catch {
        // Private browsing, or no room left.
      }
    },
  };
}

/** Leaves out what this version of the app does not know, such as a style that is gone. */
function read(): Night[] {
  return stored()
    .slice(0, MOST_NIGHTS)
    .flatMap((night) => {
      const { seed, route, sounds } = Object(night) as Record<string, unknown>;
      if (typeof seed !== 'number') return [];
      return [{ seed, route: listOf(route).filter(isStyle), sounds: listOf(sounds).filter(isId) }];
    });
}

function stored(): readonly unknown[] {
  try {
    return listOf(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
  } catch {
    return [];
  }
}

const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const isStyle = (value: unknown): value is StyleId => STYLES.some((style) => style === value);
const isId = (value: unknown): value is SoundId => typeof value === 'string';
