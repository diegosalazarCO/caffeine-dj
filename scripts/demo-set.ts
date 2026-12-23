// The five songs of the public demo: where each came from and what is done to it. `demo-tracks.ts`
// turns this into the files, their measurements and the manifest.
import type { Cues, TrackAnalysis } from '../src/core/track.ts';

/** One entry of `public/demo-manifest.json`. */
export interface DemoTrack {
  readonly id: string;
  /** Relative, because the site lives under `/caffeine-dj/`. */
  readonly file: string;
  readonly title: string;
  readonly artist: string;
  readonly genre: string;
  readonly license: 'CC0-1.0' | 'CC-BY-3.0' | 'CC-BY-4.0';
  readonly licenseUrl: string;
  readonly sourceUrl: string;
  readonly analysis: TrackAnalysis;
}

/** What to do with the original. Bars count from `downbeatS`. */
export interface Recipe extends Omit<DemoTrack, 'file' | 'analysis'> {
  readonly original: { readonly url: string; readonly sha256: string };
  /** Tempo of the original, and the second where the first bar that is kept starts. */
  readonly bpm: number;
  readonly downbeatS: number;
  /** Bars kept. */
  readonly bars: number;
  /** Beats left out in front of a bar. */
  readonly skip?: { readonly beforeBar: number; readonly beats: number };
  /** Plays the original at another sample rate, as a record at another speed: slower is also lower. */
  readonly retune?: { readonly fromHz: number; readonly toHz: number };
  readonly gainDb: number;
  /** Only for the song that is too quiet to be raised without one. */
  readonly limit?: boolean;
  /** The players move against the beat, evenly between two bars, and stay there. */
  readonly drift?: { readonly fromBar: number; readonly toBar: number; readonly byS: number };
  readonly camelot: string;
  readonly cues: Cues;
}

const CC0 = {
  license: 'CC0-1.0',
  licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
} as const;
const CC_BY_3 = {
  license: 'CC-BY-3.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/3.0/',
} as const;
const CC_BY_4 = {
  license: 'CC-BY-4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
} as const;
const FMA_FILES = 'https://files.freemusicarchive.org/storage-freemusicarchive-org/tracks';
const NAKARADA_FILES = 'https://d19p7hqu4j8vx0.cloudfront.net/media/media';

/** In playing order. */
export const demoSet: readonly Recipe[] = [
  {
    id: 'rising-sun',
    title: 'House of the Rising Sun',
    artist: 'HoliznaCC0',
    genre: 'Blues rock',
    ...CC0,
    sourceUrl:
      'https://freemusicarchive.org/music/holiznacc0/house-of-the-rising-sun/house-of-the-rising-sun/',
    original: {
      url: `${FMA_FILES}/UuS2LvIJRrA6rYTTrGuFI0XzTtESTF0e8XI0reUj.mp3`,
      sha256: '46a73666141b5ef23c5db6c9bad9275eb682113976bf549ec212c66d7e8869c1',
    },
    bpm: 150,
    downbeatS: 25.046,
    bars: 62,
    gainDb: -3.9,
    camelot: '8A',
    // The voice comes in just before bar 2. Verse one and its answer end at bar 24.
    cues: { mixInBar: 16, dropBar: 1, mixOutBar: 24 },
  },
  {
    id: 'ode-to-joy',
    title: 'Ode to Joy',
    artist: 'Ondrosik',
    genre: 'Electronic',
    ...CC0,
    sourceUrl:
      'https://freemusicarchive.org/music/Ondrosik/back-to-the-roots/l-v-beethoven-symphony-no-9-ode-to-joy-electronic-cover/',
    original: {
      url: `${FMA_FILES}/dUDN2m61tRJLPlsCnQtBtul4NpiCg7Kb4gbGA1lO.mp3`,
      sha256: 'ea7d6592500cf970d9abfe313e88691ec180f9a328912a96f85fd6f2528a9b56',
    },
    bpm: 145,
    downbeatS: 59.84,
    bars: 67,
    // A semitone down, from D flat to C: the key of House of the Rising Sun, and next to it in the set.
    retune: { fromHz: 44_100, toHz: 41_667 },
    gainDb: 3.4,
    limit: true,
    camelot: '8B',
    // The tune starts at bar 16, returns louder at bar 33 and ends with the phrase from bar 45.
    cues: { mixInBar: 0, dropBar: 16, mixOutBar: 41 },
  },
  {
    id: 'swan-lake',
    title: 'Swan Lake Dub',
    artist: 'DuBoLoGy',
    genre: 'Dub',
    ...CC_BY_3,
    sourceUrl: 'https://archive.org/details/adr-002',
    original: {
      url: 'https://archive.org/download/adr-002/8_-_DuBoLoGy_-_Swan_Lake_Dub.mp3',
      sha256: '82fbc68dc5de610a4a9070f7282c0f7a99479cfb3a88c4087bdf366ae798f3d4',
    },
    bpm: 136,
    downbeatS: 81.916,
    bars: 64,
    gainDb: -3.8,
    camelot: '10A',
    // The theme alone, then with drums from bar 4. They stop at bar 40, and the mix is over by then.
    cues: { mixInBar: 0, dropBar: 4, mixOutBar: 32 },
  },
  {
    id: 'mountain-king',
    title: 'Hall of the Metal King',
    artist: 'Alexander Nakarada',
    genre: 'Metal',
    ...CC_BY_4,
    sourceUrl: 'https://creatorchords.com/music/hall-of-the-metal-king/',
    original: {
      url: `${NAKARADA_FILES}/data/mp3s/Hall_of_the_Metal_King.mp3`,
      sha256: '0f9082bd4369f7612d4fa1ae7b555d5c87005ee3dde64e8e955b0f2777dc026c',
    },
    bpm: 125,
    downbeatS: 7.731,
    bars: 60,
    gainDb: -2.5,
    // The band stops at bar 32, and the orchestra after it plays early.
    drift: { fromBar: 32, toBar: 34, byS: -0.031 },
    camelot: '7A',
    // The tune creeps in at bar 4 and is clear from bar 8. The band stops at bar 32.
    cues: { mixInBar: 0, dropBar: 8, mixOutBar: 32 },
  },
  {
    id: 'drunken-sailor',
    title: 'Drunken Sailor',
    artist: 'Alexander Nakarada',
    genre: 'Folk rock',
    ...CC_BY_4,
    sourceUrl: 'https://creatorchords.com/music/drunken-sailor/',
    original: {
      url: `${NAKARADA_FILES}/Drunken_Sailor.mp3`,
      sha256: '0a52ab89794bff7c7be44127bcc597c204a3eb06e95191ca220d6d714d827bae',
    },
    bpm: 122,
    downbeatS: 1.499,
    bars: 58,
    // A held chord of a bar and a half, which would move every bar line after it by half a bar.
    skip: { beforeBar: 20, beats: 6 },
    gainDb: -1.2,
    camelot: '7A',
    // The shanty is played from bar 4 to 19, and again from bar 36.
    cues: { mixInBar: 0, dropBar: 4, mixOutBar: 40 },
  },
];
