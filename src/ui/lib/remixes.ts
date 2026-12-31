import type { Crate } from '../../core/ports.ts';
import { REMIX_PREFIX, remixesIn } from '../../core/wish.ts';

export const DJS = [
  { value: 'remixer', label: 'Remixer' },
  { value: 'selector', label: 'Selector' },
] as const;
export type Dj = (typeof DJS)[number]['value'];

/**
 * Tells somebody who has never seen a DJ what this one does. With loops the Remixer plays live. The songs are the owner's in
 * the studio and other people's in the demo, so nothing here says whose they are. Null as long as nobody knows whether
 * there are loops: an empty line keeps the place.
 */
export function whatDoes(dj: Dj, live: boolean | null): string {
  if (dj === 'selector') return 'Plays whole songs, one into the next.';
  if (live === null) return '\u00a0';
  return live ? 'Plays live with parts of many songs.' : 'Plays mixes made of parts of many songs.';
}

export interface Remix {
  readonly id: string;
  readonly label: string;
  readonly parts: number;
}

export const listRemixes = (crates: readonly Crate[]): Remix[] =>
  remixesIn(crates).map(({ id, name, tracks }) => ({
    id,
    label: name.slice(REMIX_PREFIX.length),
    parts: tracks.length,
  }));
