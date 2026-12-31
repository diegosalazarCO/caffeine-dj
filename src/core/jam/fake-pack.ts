// A made-up pack for tests in any layer: as large as the real one, and just as fussy about what fits over what. There
// are no files behind its sounds. The app never imports this.
import { drawnInTurn, seededRandom } from '../lib/random.ts';
import {
  BEAT_FRAMES,
  liesOver,
  parsePack,
  ROOM_IDS,
  ROOMS,
  STYLES,
  type Home,
  type LoopFile,
  type Pack,
  type PackFile,
  type PadLayer,
  type RoomId,
  type StyleId,
} from './loops.ts';

/** What is cut out of a song in one go: `beat` is its kick, snare and hats, and a band comes with its bass. */
type Source = 'beat' | 'perc' | 'band' | 'riff' | 'voice';

/** How often each is cut for a genre in one tempo, and out of how many songs. */
type Supply = Readonly<Record<Source | 'songs', number>>;

/** As the plan of the real pack has it. */
const USUAL: Supply = { songs: 16, beat: 10, perc: 8, band: 14, riff: 10, voice: 16 };
/** These are meant to fill an hour alone. */
const MANY: Supply = { songs: 20, beat: 20, perc: 14, band: 26, riff: 18, voice: 24 };
/** Hardly enough to be played at all, as in a tempo that few songs of a genre have. */
const FEW: Supply = { songs: 6, beat: 5, perc: 4, band: 6, riff: 4, voice: 6 };

/** Metal goes from the slowest tempo to the fastest and leaves one out, and the others of three show what a few do. */
const SUPPLIES: Readonly<Record<StyleId, Partial<Record<RoomId, Supply>>>> = {
  rock: { fast: USUAL },
  metal: { dembow: FEW, house: FEW, fast: { ...USUAL, songs: 13 }, rush: { ...FEW, band: 10 } },
  metalcore: { fast: USUAL },
  dubstep: { fast: { ...USUAL, songs: 14 } },
  rave: { house: USUAL, fast: FEW, rush: { ...USUAL, songs: 12 } },
  electronic: { fast: { ...USUAL, songs: 9, perc: 7, riff: 8, voice: 9 } },
  house: { house: MANY },
  funk: { house: { ...USUAL, songs: 14 } },
  tropical: { fast: { ...USUAL, songs: 15 } },
  cumbia: { slow: USUAL },
  vallenato: { dembow: MANY },
  salsa: { dembow: { ...MANY, songs: 18 } },
  reggaeton: { slow: { ...USUAL, songs: 17 } },
  dembow: { dembow: MANY },
};
/** For tests that need just one tempo for each genre: the one in which it has most songs. */
export const USUAL_ROOM: Readonly<Record<StyleId, RoomId>> = {
  ...{ rock: 'fast', metal: 'fast', metalcore: 'fast', dubstep: 'fast' },
  ...{ rave: 'house', electronic: 'fast', house: 'house', funk: 'house' },
  ...{ tropical: 'fast', cumbia: 'slow', vallenato: 'dembow', salsa: 'dembow' },
  ...{ reggaeton: 'slow', dembow: 'dembow' },
};
/** In each genre and tempo one beat has no snare that is worth keeping, and one has no hats. */
const WITHOUT: readonly PadLayer[] = ['snare', 'hats'];
/** Loops of each layer. */
export const loopCountsOf = ({ style, room }: Home): Readonly<Record<PadLayer, number>> => {
  const { beat, perc, band, riff, voice } = SUPPLIES[style][room]!;
  return { kick: beat, snare: beat - 1, hats: beat - 1, perc, bass: band, band, riff, voice };
};
/** So many come from one song at most. */
const MOST_OF_A_SONG: Readonly<Record<Source, number>> = {
  beat: 2,
  perc: 1,
  band: 2,
  riff: 1,
  voice: 2,
};
const STEREO: readonly PadLayer[] = ['snare', 'hats', 'perc', 'band', 'riff'];
/** Of its songs, about so many are good enough for one layer. */
const GOOD_SHARE = 0.7;
/** Of the beds of its room, a voice or a riff fits at least and at most so many, and nearly always those of its own song. */
const FITS = [0.25, 0.6] as const;
const OWN_FITS = 0.8;
/** The loop goes on so far on both sides. Outside the pickup and the ending of a voice it is silence. */
const EDGE_FRAMES = 4_800;
const MOST_PICKUP_BEATS = 2;

const FIRST_WORDS =
  'Paper Velvet Painted Distant Hollow Crooked Sleeping Borrowed Folded Wooden Seventh Marble Silver Restless Tangled Amber Midnight';
const LAST_WORDS =
  'Lantern Orchard Compass Harbour Staircase Umbrella Satellite Teapot Meadow Tramway Postcard Lighthouse Cardigan Windmill Pretzel Balcony';
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';

interface Song {
  readonly title: string;
  readonly id: string;
  /** Passages of 8 bars that do not touch, in no order. Each loop is cut from one of them. */
  readonly bars: readonly number[];
}

/**
 * The same seed always gives the same pack, and within one test file the very same one: a pack never changes, and making
 * one takes as long as a minute of an evening. For a pack that the Mac sends anew, parse `fakePackFile`.
 */
export function fakePack(seed = 1): Pack {
  const made = packs.get(seed) ?? parsePack(fakePackFile(seed))!;
  packs.set(seed, made);
  return made;
}
const packs = new Map<number, Pack>();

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
  const loops = STYLES.flatMap((style) =>
    ROOM_IDS.flatMap((room) => {
      const supply = SUPPLIES[style][room];
      if (!supply) return [];
      const songs = titles.splice(0, supply.songs).map(songOf);
      return loopsOf({ style, room }, supply, songs, () => idOf(16), random);
    }),
  );
  const effects = ROOM_IDS.flatMap((room) =>
    (['rise', 'rise', 'hit', 'hit'] as const).map((kind) => ({
      ...{ id: idOf(16), room, kind, beats: kind === 'rise' ? 8 : 4 },
      ...{ lead: EDGE_FRAMES, tail: EDGE_FRAMES, channels: 2 as const },
    })),
  );
  return {
    version: 3,
    beatFrames: BEAT_FRAMES,
    loops: withFits(loops, random),
    effects,
  };
}

/** All loops of a genre in one tempo. What voices and riffs fit is still open, as that takes the beds of the whole room. */
function loopsOf(
  home: Home,
  supply: Supply,
  songs: readonly Song[],
  newId: () => string,
  random: () => number,
): LoopFile[] {
  /** The songs that are cut for it: one time each first, and then a second time. */
  const sourcesOf = (source: Source) => {
    const [count, most] = [supply[source], MOST_OF_A_SONG[source]];
    const good = Math.max(Math.ceil(count / most), Math.round(GOOD_SHARE * songs.length));
    const chosen = shuffled(songs, random).slice(0, good);
    return Array.from({ length: count }, (_, i) => ({
      song: chosen[i % chosen.length]!,
      turn: Math.floor(i / chosen.length),
    }));
  };
  const cut = (layer: PadLayer, song: Song, bar: number): LoopFile => ({
    ...{ ...home, id: newId(), layer, song: song.title, songId: song.id, bar },
    ...{ lead: EDGE_FRAMES, tail: EDGE_FRAMES },
    channels: STEREO.includes(layer) ? 2 : 1,
  });
  const bedOf = (song: Song, bar: number) => `${song.id}-${bar}`;
  // Each has passages of its own, so that nothing is heard twice at once. Only a voice shares those of the beds.
  const beds = sourcesOf('band').map(({ song, turn }) => ({ song, bar: song.bars[turn]! }));
  const passageOf = (song: Song, turn: number) =>
    beds.filter((bed) => bed.song === song)[turn]?.bar ?? song.bars[6 + turn]!;
  const { beatFrames } = ROOMS[home.room];
  const outside = () => EDGE_FRAMES + Math.round(random() * MOST_PICKUP_BEATS * beatFrames);

  return [
    ...sourcesOf('beat').flatMap(({ song, turn }, i) =>
      (['kick', 'snare', 'hats'] as const)
        .filter((layer) => layer !== WITHOUT[i])
        .map((layer) => cut(layer, song, song.bars[2 + turn]!)),
    ),
    ...sourcesOf('perc').map(({ song }) => cut('perc', song, song.bars[4]!)),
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

/** Says of each voice and riff which beds of its room it fits. The one that it was cut with is always one of them. */
function withFits(loops: readonly LoopFile[], random: () => number): LoopFile[] {
  const bands = loops.filter(({ layer }) => layer === 'band');
  return loops.map((loop) => {
    if (!liesOver(loop.layer)) return loop;
    const all = bands.filter(({ room }) => room === loop.room);
    const [least, most] = [Math.ceil(FITS[0] * all.length), Math.floor(FITS[1] * all.length)];
    const count = least + Math.floor(random() * (most - least + 1));
    const isOwn = ({ songId }: LoopFile) => songId === loop.songId && random() < OWN_FITS;
    const own = all.filter((band) => band.bed !== loop.bed && isOwn(band));
    const others = shuffled(
      all.filter((band) => band.bed !== loop.bed && !own.includes(band)),
      random,
    );
    const beds = [...own, ...others].map(({ bed }) => bed!);
    return { ...loop, over: [...(loop.bed ? [loop.bed] : []), ...beds].slice(0, count) };
  });
}

const shuffled = <T>(items: readonly T[], random: () => number): T[] =>
  drawnInTurn(items, () => 1, random);
