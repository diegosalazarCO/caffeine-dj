import type { StyleId } from './jam/loops.ts';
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
  /** There while the library has remixes. What was picked for the other DJ stays as it is meanwhile. */
  readonly remixer?: {
    /** Remixes play, and no songs. */
    readonly on: boolean;
    /** Ids of the crates that play. None at all means every remix. */
    readonly chosen: readonly string[];
    /** The genres that are locked in while it plays live. None at all means every one. */
    readonly styles?: readonly StyleId[];
  };
}

/**
 * The playlists for one occasion, which can be played alone. This is the only place that knows its name: `label` is what
 * the listener reads, and `prefix` is how the names of its playlists begin. Each can be changed without the other.
 */
export const SECTION = { label: 'Latina', prefix: 'Latina - ' } as const;

/**
 * There are two DJs. The Selector plays whole songs, one into the next. The Remixer plays remixes: long mixes that were
 * made on the Mac out of the voices, drums and basses of many songs. Each remix is a crate whose name begins like this,
 * and its parts are the files in it.
 */
export const REMIX_PREFIX = 'Remix - ';

const NOTHING: Picks = { moods: [], leftOut: [] };

export const isInSection = ({ name }: Crate): boolean => name.startsWith(SECTION.prefix);

export const isRemix = ({ name }: Pick<Crate, 'name'>): boolean => name.startsWith(REMIX_PREFIX);

const isFilled = ({ tracks }: Crate): boolean => tracks.length > 0;

export const remixesIn = (crates: readonly Crate[]): Crate[] =>
  crates.filter((crate) => isRemix(crate) && isFilled(crate));

/** All that the DJ who plays now could play, whatever is left out. */
export const cratesOfDj = (crates: readonly Crate[], { remixer }: Wish): Crate[] =>
  remixer?.on ? remixesIn(crates) : crates.filter((crate) => !isRemix(crate) && isFilled(crate));

/** The crates that the songs come from, or the parts of the remixes. Neither DJ plays what belongs to the other. */
export function cratesFor(
  crates: readonly Crate[],
  { leftOut, section, remixer }: Wish,
): readonly Crate[] {
  if (remixer?.on) {
    const { chosen } = remixer;
    return crates.filter(
      (crate) => isRemix(crate) && (!chosen.length || chosen.includes(crate.id)),
    );
  }
  return crates.filter(
    (crate) =>
      !isRemix(crate) && !leftOut.includes(crate.id) && (!section?.on || isInSection(crate)),
  );
}

/** A remix is what it is, so the Remixer knows no moods. */
export const moodsOf = ({ moods, remixer }: Wish): readonly Mood[] => (remixer?.on ? [] : moods);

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

/** The same wish for a library that has changed. One without any playlist says nothing about it. */
export const wishFor = (crates: readonly Crate[], wish: Wish): Wish =>
  crates.length ? withRemixer(crates, withSection(crates, wish)) : wish;

/**
 * The Remixer comes with the first remix, and goes with the last one. The Selector plays then. It also plays when the
 * Remixer comes, unless it has nothing to play.
 */
function withRemixer(crates: readonly Crate[], { remixer, ...wish }: Wish): Wish {
  const remixes = remixesIn(crates).map(({ id }) => id);
  if (!remixes.length) return wish;
  const chosen = remixer?.chosen.filter((id) => remixes.includes(id)) ?? [];
  const on = remixer?.on ?? !cratesOfDj(crates, wish).length;
  return { ...wish, remixer: { ...remixer, on, chosen } };
}

/**
 * The section comes with its first songs. With the last ones it goes, and is
 * turned off, or it would be on without a way to turn it off.
 */
function withSection(crates: readonly Crate[], wish: Wish): Wish {
  const hasSection = crates.some((crate) => isInSection(crate) && isFilled(crate));
  if (hasSection === (wish.section !== undefined)) return wish;
  if (hasSection) return { ...wish, section: { on: false, aside: NOTHING } };
  const { section: _, ...rest } = wish.section?.on ? { ...wish, ...toggledSection(wish) } : wish;
  return rest;
}
