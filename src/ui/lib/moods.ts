import { MOODS, type Mood } from '../../core/mood.ts';

export interface Tile {
  readonly label: string;
  readonly colour: string;
  /** Too dark for ink, so the words on it have the colour of the page. */
  readonly dark?: true;
}

/** One family of flat colours. The browser tests measure that the words on each can be read. */
export const TILES: Record<Mood, Tile> = {
  hacker: { label: 'Hacker', colour: '#26b05e' },
  underground: { label: 'Underground', colour: '#5b3563', dark: true },
  heavy: { label: 'Heavy', colour: '#f2604a' },
  training: { label: 'Training', colour: '#ff9436' },
  party: { label: 'Party', colour: '#f583ba' },
  sunny: { label: 'Sunny', colour: '#ffcf3a' },
  indie: { label: 'Indie', colour: '#8a4b2f', dark: true },
  melancholic: { label: 'Melancholic', colour: '#8ea4c8' },
  late: { label: 'Late Night', colour: '#2b4192', dark: true },
  chill: { label: 'Chill', colour: '#8fd6c8' },
};

/** Puts a mood in or takes it out. They stay in the order of the tiles. */
export function toggled(chosen: readonly Mood[], mood: Mood): Mood[] {
  return MOODS.filter((other) => chosen.includes(other) !== (other === mood));
}
