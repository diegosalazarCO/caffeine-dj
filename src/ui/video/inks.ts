// The inks of a film, besides the figure's own: one for each kind of instrument in the score, one for its staff and
// one for the line of now. A style of the scene names its ink by its number here.
import type { Role } from '../../core/sheet/sheet.ts';
import { STRAND_COUNT } from '../../core/sheet/strands.ts';
import { KEEPS_TIME, type Line } from './score.ts';

/** The custom properties of `palette.css` in the order of their numbers, from 1 on. The figure's own ink is 0. */
export const INK_NAMES = [
  '--strand-tune',
  '--strand-chords',
  '--strand-bass',
  '--strand-drums',
  '--rule',
  '--ink',
] as const;

const inkOf = (name: (typeof INK_NAMES)[number]) => INK_NAMES.indexOf(name) + 1;

/** The voice has the colour of the cables, which stays the one loud colour. What only keeps time is grey. */
export const ROLE_INKS: Readonly<Record<Role, number>> = {
  voice: 0,
  tune: inkOf('--strand-tune'),
  chords: inkOf('--strand-chords'),
  bass: inkOf('--strand-bass'),
  kick: inkOf('--strand-drums'),
  drum: inkOf('--strand-drums'),
  cymbal: inkOf('--strand-drums'),
};
export const STAFF_INK = inkOf('--rule');
export const NOW_INK = inkOf('--ink');

/**
 * For each strand of the figure, the ink of the instruments that sound on it for the longest in this song. A drum
 * counts only where nothing with a pitch plays: a snare shares its strand with the high notes of the voice. A strand
 * on which nothing sounds keeps the figure's own ink, and so does the first one: its cables draw the outline of the
 * body.
 */
export function strandInks(lines: readonly Line[]): number[] {
  const sounds = Array.from({ length: STRAND_COUNT }, () => new Map<number, number>());
  for (const { role, notes } of lines)
    for (const { strand, atS, endS } of notes) {
      const ink = ROLE_INKS[role];
      const longS = (KEEPS_TIME.includes(role) ? BESIDE_A_NOTE : 1) * (endS - atS);
      sounds[strand]!.set(ink, (sounds[strand]!.get(ink) ?? 0) + longS);
    }
  return sounds.map((inks, strand) =>
    strand === 0 ? 0 : ([...inks].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0),
  );
}
/** What a second of a drum counts against a second of a note. */
const BESIDE_A_NOTE = 1e-6;
