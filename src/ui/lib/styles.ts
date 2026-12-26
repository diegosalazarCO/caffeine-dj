import { STYLE, type PadLayer, type Part, type StyleId } from '../../core/jam/loops.ts';
import { SECTION_TILE, tileOf, TILES, type Tile } from './moods.ts';

const styled = (style: StyleId, { colour }: Pick<Tile, 'colour'>): Tile => ({
  label: STYLE[style].name,
  colour,
});
const own = (style: StyleId): Tile => tileOf(STYLE[style].name, style);

/**
 * Most have the colour of a mood that they are close to, so that there is one family of colours on the page. There are more
 * genres than moods, so three have one of their own, a shade away from the others, under their own name in `palette.css`.
 */
export const STYLE_TILES: Readonly<Record<StyleId, Tile>> = {
  rock: styled('rock', TILES.heavy),
  metal: styled('metal', TILES.underground),
  metalcore: styled('metalcore', TILES.late),
  dubstep: own('dubstep'),
  rave: own('rave'),
  electronic: styled('electronic', TILES.chill),
  house: styled('house', TILES.hacker),
  funk: own('funk'),
  tropical: styled('tropical', TILES.sunny),
  cumbia: styled('cumbia', TILES.training),
  vallenato: styled('vallenato', TILES.melancholic),
  salsa: styled('salsa', SECTION_TILE),
  reggaeton: styled('reggaeton', TILES.party),
  dembow: styled('dembow', TILES.indie),
};

export const LAYER_NAMES: Readonly<Record<PadLayer, string>> = {
  kick: 'Kick',
  snare: 'Snare',
  hats: 'Hats',
  perc: 'Perc',
  bass: 'Bass',
  band: 'Chords',
  riff: 'Lead',
  voice: 'Voice',
};

export const PART_NAMES: Readonly<Record<Part, string>> = {
  drums: 'Drums',
  hats: 'Hats',
  perc: 'Perc',
  bed: 'Bass & chords',
  riff: 'Lead',
  voice: 'Voice',
};
