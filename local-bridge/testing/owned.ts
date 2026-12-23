import type { Owned } from '../owned.ts';

/** A library that holds these ids, and nothing else. */
export const owned = (ids: Partial<Record<keyof Owned, string[]>> = {}): Owned => ({
  here: new Set(ids.here),
  elsewhere: new Set(ids.elsewhere),
  removed: new Set(ids.removed),
});
