import type { Crate } from '../../core/ports.ts';
import { REMIX_PREFIX, remixesIn } from '../../core/wish.ts';

/** Who plays. The words tell somebody who has never seen a DJ what each of them does. */
export const DJS = [
  { value: 'selector', label: 'Selector', does: 'Plays your songs, one into the next.' },
  { value: 'remixer', label: 'Remixer', does: 'Plays mixes made of parts of your songs.' },
] as const;
export type Dj = (typeof DJS)[number]['value'];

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
