// A made-up pack for tests in any layer: as large as the real one, and just as fussy about what fits over what. There
// are no files behind its sounds. The app never imports this.
import { drawnInTurn, seededRandom } from '../lib/random.ts';
import {
  parsePack,
  ROOMS,
  STYLE,
  STYLES,
  type LoopFile,
  type Pack,
  type PackFile,
  type PadLayer,
  type RoomId,
  type StyleId,
} from './loops.ts';

type Part = Exclude<PadLayer, 'bass'>;

/** Loops of each layer, as the plan of the real pack has them. A band counts with its bass. */
const USUAL: Readonly<Record<Part, number>> = {
  drums: 10,
  shakers: 8,
  band: 14,
  riff: 10,
  voice: 16,
};
export const LOOP_COUNTS: Readonly<Record<StyleId, Readonly<Record<Part, number>>>> = {
  rock: USUAL,
  metal: USUAL,
  metalcore: USUAL,
  electronic: { ...USUAL, shakers: 7, riff: 8, voice: 9 },
  tropical: USUAL,
  cumbia: USUAL,
  reggaeton: USUAL,
};
const SONG_COUNTS: Readonly<Record<StyleId, number>> = {
  rock: 16,
  metal: 13,
  metalcore: 16,
  electronic: 9,
  tropical: 15,
  cumbia: 16,
  reggaeton: 17,
};
/** So many loops of a layer come from one song at most. */
const MOST_OF_A_SONG: Readonly<Record<Part, number>> = {
  drums: 2,
  shakers: 1,
  band: 2,
  riff: 1,
  voice: 2,
};
/** Of the songs of a style, about so many are good enough for one layer. */
const GOOD_SHARE = 0.7;
/** Of the beds of its room, a voice or a riff fits at least and at most so many. */
const FITS = [0.25, 0.6] as const;
/** The loop goes on so far on both sides. Outside the pickup and the ending of a voice it is silence. */
const EDGE_FRAMES = 4_800;
const MOST_PICKUP_BEATS = 2;

const FIRST_WORDS =
  'Paper Velvet Painted Distant Hollow Crooked Sleeping Borrowed Folded Wooden Seventh Marble';
const LAST_WORDS =
  'Lantern Orchard Compass Harbour Staircase Umbrella Satellite Teapot Meadow Tramway Postcard Lighthouse';
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';

interface Song {
  readonly title: string;
  readonly id: string;
  /** Passages of 8 bars that do not touch, in no order. Each loop is cut from one of them. */
  readonly bars: readonly number[];
}

/** The same seed always gives the same pack. */
export function fakePack(seed = 1): Pack {
  return parsePack(fakePackFile(seed))!;
}

/** As the Mac writes it. */
export function fakePackFile(seed = 1): PackFile {
  const random = seededRandom(seed);
  const idOf = (length: number) =>
    Array.from({ length }, () => LETTERS[Math.floor(random() * LETTERS.length)]).join('');
  const titles = shuffled(
    FIRST_WORDS.split(' ').flatMap((first) =>
      LAST_WORDS.split(' ').map((last) => `${first} ${last}`),
    ),
    random,
  );
  const songOf = (title: string): Song => {
    const first = Math.floor(random() * 8);
    const bars = shuffled(
      Array.from({ length: 12 }, (_, i) => first + 8 * i),
      random,
    );
    return { title, id: idOf(10), bars };
  };
  const cutLoops = (style: StyleId): readonly LoopFile[] => {
    const songs = titles.splice(0, SONG_COUNTS[style]).map(songOf);
    return loopsOf(style, songs, () => idOf(16), random);
  };
  const loops = STYLES.flatMap(cutLoops);
  const effects = (['slow', 'fast'] as const).flatMap((room) =>
    (['rise', 'rise', 'hit', 'hit'] as const).map((kind) => ({
      ...{ id: idOf(16), room, kind, beats: kind === 'rise' ? 8 : 4 },
      ...{ lead: EDGE_FRAMES, tail: EDGE_FRAMES, channels: 2 as const },
    })),
  );
  return {
    version: 1,
    beatFrames: { slow: ROOMS.slow.beatFrames, fast: ROOMS.fast.beatFrames },
    loops: withFits(loops, random),
    effects,
  };
}

/** All loops of one style. What voices and riffs fit is still open, as that takes the beds of the whole room. */
function loopsOf(
  style: StyleId,
  songs: readonly Song[],
  newId: () => string,
  random: () => number,
): LoopFile[] {
  /** The songs from which the loops of a layer come: one of each first, and then a second one. */
  const sourcesOf = (layer: Part) => {
    const [count, most] = [LOOP_COUNTS[style][layer], MOST_OF_A_SONG[layer]];
    const good = Math.max(Math.ceil(count / most), Math.round(GOOD_SHARE * songs.length));
    const chosen = shuffled(songs, random).slice(0, good);
    return Array.from({ length: count }, (_, i) => ({
      song: chosen[i % chosen.length]!,
      turn: Math.floor(i / chosen.length),
    }));
  };
  const cut = (layer: PadLayer, song: Song, bar: number): LoopFile => ({
    ...{ id: newId(), style, layer, song: song.title, songId: song.id, bar },
    ...{ lead: EDGE_FRAMES, tail: EDGE_FRAMES },
    channels: layer === 'drums' || layer === 'band' || layer === 'riff' ? 2 : 1,
  });
  const bedOf = (song: Song, bar: number) => `${song.id}-${bar}`;
  // Each layer has passages of its own, so that nothing is heard twice at once. Only a voice shares those of the beds.
  const beds = sourcesOf('band').map(({ song, turn }) => ({ song, bar: song.bars[turn]! }));
  const passageOf = (song: Song, turn: number) =>
    beds.filter((bed) => bed.song === song)[turn]?.bar ?? song.bars[6 + turn]!;
  const beatFrames = ROOMS[STYLE[style].room].beatFrames;
  const outside = () => EDGE_FRAMES + Math.round(random() * MOST_PICKUP_BEATS * beatFrames);

  return [
    ...sourcesOf('drums').map(({ song, turn }) => cut('drums', song, song.bars[2 + turn]!)),
    ...sourcesOf('shakers').map(({ song }) => cut('shakers', song, song.bars[4]!)),
    ...beds.flatMap(({ song, bar }) =>
      (['bass', 'band'] as const).map((layer) => ({
        ...cut(layer, song, bar),
        bed: bedOf(song, bar),
      })),
    ),
    ...sourcesOf('riff').map(({ song }) => cut('riff', song, song.bars[5]!)),
    ...sourcesOf('voice').map(({ song, turn }) => {
      const bar = passageOf(song, turn);
      const hasBed = beds.some((bed) => bed.song === song && bed.bar === bar);
      return {
        ...cut('voice', song, bar),
        ...{ lead: outside(), tail: outside() },
        ...(hasBed && { bed: bedOf(song, bar) }),
        enters: [0, 1, 2, 3, 4, 5, 6, 7].filter((at) => at % 4 === 0 || random() < 0.4),
      };
    }),
  ];
}

/** Says of each voice and riff which beds of its room it fits. Its own is always one of them. */
function withFits(loops: readonly LoopFile[], random: () => number): LoopFile[] {
  const bedsOf = (room: RoomId) =>
    loops.flatMap(({ layer, style, bed }) =>
      layer === 'band' && bed && STYLE[style].room === room ? [bed] : [],
    );
  const beds = { slow: bedsOf('slow'), fast: bedsOf('fast') };
  return loops.map((loop) => {
    if (loop.layer !== 'voice' && loop.layer !== 'riff') return loop;
    const all = beds[STYLE[loop.style].room];
    const [least, most] = [Math.ceil(FITS[0] * all.length), Math.floor(FITS[1] * all.length)];
    const count = least + Math.floor(random() * (most - least + 1));
    const others = shuffled(
      all.filter((bed) => bed !== loop.bed),
      random,
    );
    return { ...loop, over: [...(loop.bed ? [loop.bed] : []), ...others].slice(0, count) };
  });
}

const shuffled = <T>(items: readonly T[], random: () => number): T[] =>
  drawnInTurn(items, () => 1, random);
