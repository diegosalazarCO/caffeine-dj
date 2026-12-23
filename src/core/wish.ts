import type { Mood } from './mood.ts';
import type { Crate } from './ports.ts';

/** What the listener picks for one mix. */
interface Picks {
  /** Songs of any of these. None at all means every song. */
  readonly moods: readonly Mood[];
  /** Ids of crates whose songs the listener does not want now. A new crate takes part by itself. */
  readonly leftOut: readonly string[];
}

/** What the listener is in the mood for. */
export interface Wish extends Picks {
  /** There while the library has songs for it. */
  readonly section?: {
    /** Nothing else plays. */
    readonly on: boolean;
    /** What was picked for the other one of the two, the section or the usual mix, until it is back. */
    readonly aside: Picks;
  };
}

/**
 * The playlists for one occasion, which can be played alone. This is the only place that knows its name: `label` is what
 * the listener reads, and `prefix` is how the names of its playlists begin. Each can be changed without the other.
 */
export const SECTION = { label: 'Latina', prefix: 'Latina - ' } as const;

const NOTHING: Picks = { moods: [], leftOut: [] };

export const isInSection = ({ name }: Crate): boolean => name.startsWith(SECTION.prefix);

/** The playlists that the songs come from. */
export function cratesFor(crates: readonly Crate[], { leftOut, section }: Wish): readonly Crate[] {
  return crates.filter(
    (crate) => !leftOut.includes(crate.id) && (!section?.on || isInSection(crate)),
  );
}

/**
 * Turns the section on or off, and takes the picks for it out again. Its moods always begin anew: with those from another
 * night, one tap would not play all of its songs.
 */
export function toggledSection({ moods, leftOut, section }: Wish): Wish {
  const on = !section?.on;
  const aside = section?.aside ?? NOTHING;
  return {
    moods: on ? [] : aside.moods,
    leftOut: aside.leftOut,
    section: { on, aside: { moods, leftOut } },
  };
}

/**
 * The same wish for a library that has changed. The section comes with its first songs. With the last ones it goes, and is
 * turned off, or it would be on without a way to turn it off. A library without any playlist says nothing about it.
 */
export function wishFor(crates: readonly Crate[], wish: Wish): Wish {
  const hasSection = crates.some((crate) => isInSection(crate) && crate.tracks.length > 0);
  if (!crates.length || hasSection === (wish.section !== undefined)) return wish;
  if (hasSection) return { ...wish, section: { on: false, aside: NOTHING } };
  const { moods, leftOut } = wish.section?.on ? toggledSection(wish) : wish;
  return { moods, leftOut };
}
