import type { Crate } from '../../core/ports.ts';
import { REMIX_PREFIX, remixesIn } from '../../core/wish.ts';

export const DJS = [
  { value: 'selector', label: 'Selector' },
  { value: 'remixer', label: 'Remixer' },
] as const;
export type Dj = (typeof DJS)[number]['value'];

/** Tells somebody who has never seen a DJ what this one does. With loops from the Mac, the Remixer plays live. */
export function whatDoes(dj: Dj, live: boolean): string {
  if (dj === 'selector') return 'Plays your songs, one into the next.';
  return live ? 'Plays live with parts of your songs.' : 'Plays mixes made of parts of your songs.';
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
