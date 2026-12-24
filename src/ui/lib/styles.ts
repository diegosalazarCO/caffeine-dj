import { STYLE, type PadLayer, type StyleId } from '../../core/jam/loops.ts';
import { TILES, type Tile } from './moods.ts';

const styled = (style: StyleId, { colour, dark }: Tile): Tile => ({
  label: STYLE[style].name,
  colour,
  ...(dark && { dark }),
});

/** Each has the colour of the mood that it is closest to, so that there is one family of colours on the page. */
export const STYLE_TILES: Readonly<Record<StyleId, Tile>> = {
  rock: styled('rock', TILES.heavy),
  metal: styled('metal', TILES.underground),
  metalcore: styled('metalcore', TILES.late),
  electronic: styled('electronic', TILES.chill),
  tropical: styled('tropical', TILES.sunny),
  cumbia: styled('cumbia', TILES.training),
  reggaeton: styled('reggaeton', TILES.party),
};

export const LAYER_NAMES: Readonly<Record<PadLayer, string>> = {
  drums: 'Drums',
  shakers: 'Shakers',
  bass: 'Bass',
  band: 'Band',
  riff: 'Riff',
  voice: 'Voice',
};
