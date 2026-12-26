import type { SessionView } from '../../app/view.ts';
import { SECTION } from '../../core/wish.ts';
import { MOODS, type Mood } from '../../core/mood.ts';

export interface Tile {
  readonly label: string;
  /** For CSS. The colours themselves are in `palette.css`, each under the name `--tile-…`. */
  readonly colour: string;
  /** Lit by the listener and not by a genre: the colour of words, with the page for the words on it. */
  readonly inverse?: true;
}

/** The pad with this name in `palette.css`. */
export const tileOf = (label: string, name: string): Tile => ({
  label,
  colour: `var(--tile-${name})`,
});

/** One family of flat colours. The words on every one of them have the same colour, `--on-tile`. */
export const TILES: Record<Mood, Tile> = {
  hacker: tileOf('Hacker', 'hacker'),
  underground: tileOf('Underground', 'underground'),
  heavy: tileOf('Heavy', 'heavy'),
  training: tileOf('Training', 'training'),
  party: tileOf('Party', 'party'),
  sunny: tileOf('Sunny', 'sunny'),
  indie: tileOf('Indie', 'indie'),
  melancholic: tileOf('Melancholic', 'melancholic'),
  late: tileOf('Late Night', 'late'),
  chill: tileOf('Chill', 'chill'),
};

export const SECTION_TILE: Tile = tileOf(SECTION.label, 'latina');

export const REMIXER_TILE: Tile = tileOf('Remixer', 'remixer');

/** What is chosen, for where the tiles themselves have no room. */
export function chosenTiles({ section, wish }: Pick<SessionView, 'section' | 'wish'>): Tile[] {
  if (wish.remixer?.on) return [REMIXER_TILE];
  return [...(section?.on ? [SECTION_TILE] : []), ...wish.moods.map((mood) => TILES[mood])];
}

/** Puts a mood in or takes it out. They stay in the order of the tiles. */
export function toggled(chosen: readonly Mood[], mood: Mood): Mood[] {
  return MOODS.filter((other) => chosen.includes(other) !== (other === mood));
}
