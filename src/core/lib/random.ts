/** Repeatable random numbers from 0 to 1 (mulberry32): the same seed always gives the same ones. */
export function seededRandom(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** All of the options in a random order. One with twice the weight is twice as likely to come first. */
export function drawnInTurn<T>(
  options: readonly T[],
  weightOf: (option: T) => number,
  random: () => number,
): T[] {
  // Efraimidis and Spirakis, 2006. An option without weight comes last.
  const keys = new Map(
    options.map((option) => {
      const weight = weightOf(option);
      return [option, weight > 0 ? random() ** (1 / weight) : -random()];
    }),
  );
  return options.toSorted((a, b) => keys.get(b)! - keys.get(a)!);
}

/** What is left of the chances of what was heard before the last one. The last one has none. */
const HEARD_LATELY = 0.4;

/** How much of its chances an option keeps, so that nothing comes back too soon. The latest is the first in the list. */
export function freshness<T>(option: T, [last, before]: readonly T[]): number {
  if (option === last) return 0;
  return option === before ? HEARD_LATELY : 1;
}
