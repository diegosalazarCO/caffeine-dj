// The songs of the public demo: where each came from and what is done to it. `demo-tracks.ts`
// turns this into the files, their measurements and the manifest.
import type { Cues, TrackAnalysis } from '../src/core/track.ts';
import type { License } from './licenses.ts';

/** One entry of `public/demo-manifest.json`. */
export interface DemoTrack {
  readonly id: string;
  /** Relative, because the site lives under `/caffeine-dj/`. */
  readonly file: string;
  readonly title: string;
  readonly artist: string;
  readonly genre: string;
  readonly license: License;
  readonly licenseUrl: string;
  readonly sourceUrl: string;
  readonly analysis: TrackAnalysis;
}

/** What to do with the original. Bars count from `downbeatS`. */
export interface Recipe extends Omit<DemoTrack, 'file' | 'licenseUrl' | 'analysis'> {
  readonly original: { readonly url: string; readonly sha256: string };
  /** Tempo of the original, and the second where the first bar that is kept starts. */
  readonly bpm: number;
  readonly downbeatS: number;
  /** Bars kept. */
  readonly bars: number;
  readonly gainDb: number;
  readonly cues: Cues;
}

const FMA = 'https://files.freemusicarchive.org/storage-freemusicarchive-org/music';
const ARCHIVE = 'https://archive.org/download';

/**
 * In playing order: neighbours are close in tempo and far apart in mood. Only the two metal songs in the middle are so
 * fast that nothing overlaps with them but the other one.
 */
export const demoSet: readonly Recipe[] = [
  {
    id: 'discipline',
    title: 'Discipline',
    artist: 'Nine Inch Nails',
    genre: 'Industrial rock',
    license: 'CC-BY-NC-SA-3.0-US',
    sourceUrl: 'https://freemusicarchive.org/music/Nine_Inch_Nails/The_Slip/Discipline/',
    original: {
      url: `${FMA}/Creative_Commons/Nine_Inch_Nails/The_Slip/Nine_Inch_Nails_-_04_-_Discipline.mp3`,
      sha256: 'c179a0d90c360f877f7de907bd63455d39888f40862698c3390a3d40abd60a4e',
    },
    bpm: 122,
    downbeatS: 15.77,
    bars: 48,
    gainDb: -2.8,
    // Bass, drums and piano, with the voice from bar 4. The chorus is bars 20 to 28.
    cues: { mixInBar: 0, dropBar: 20, mixOutBar: 28 },
  },
  {
    id: 'night-owl',
    title: 'Night Owl',
    artist: 'Broke For Free',
    genre: 'Chillwave',
    license: 'CC-BY-3.0',
    sourceUrl:
      'https://freemusicarchive.org/music/Broke_For_Free/Directionless_EP/Broke_For_Free_-_Directionless_EP_-_01_Night_Owl/',
    original: {
      url: `${FMA}/WFMU/Broke_For_Free/Directionless_EP/Broke_For_Free_-_01_-_Night_Owl.mp3`,
      sha256: '7952dce61b28f454ff3ee0183f85df52b2a9f2edfcd6a0ebafc12f981f666ed5',
    },
    bpm: 129,
    downbeatS: 52.094,
    bars: 46,
    gainDb: -4.1,
    // The tune over a light beat, a second of silence, and all of it from bar 4, just when a short mix swaps the bass.
    cues: { mixInBar: 0, dropBar: 4, mixOutBar: 28 },
  },
  {
    id: '34-ghosts',
    title: '34 Ghosts IV',
    artist: 'Nine Inch Nails',
    genre: 'Instrumental',
    license: 'CC-BY-NC-SA-3.0-US',
    sourceUrl: 'https://freemusicarchive.org/music/Nine_Inch_Nails/Ghosts_I-IV/',
    original: {
      url: `${ARCHIVE}/nineinchnails_ghosts_I_IV/34_Ghosts_IV_320kb.mp3`,
      sha256: '685a0dcb7a390e4ab42b56bea6127486f259fcaa7c497a5e55497771a85653d5',
    },
    bpm: 128,
    downbeatS: 3.656,
    bars: 56,
    gainDb: -1.5,
    // The banjo that a famous country rap was built on. Its drums stop at bar 36, so a short mix has to be over by then.
    // It is played by hand, so the attacks lie around the beat. Counted at twice the tempo of its drums.
    cues: { mixInBar: 0, dropBar: 16, mixOutBar: 28 },
  },
  {
    id: 'clay-heart',
    title: 'Clay Heart',
    artist: 'Nihilore',
    genre: 'Post-rock',
    license: 'CC-BY-4.0',
    sourceUrl: 'https://www.nihilore.com/license',
    original: {
      url: 'https://www.nihilore.com/s/Clay-Heart.mp3',
      sha256: 'be81c220bcaa1ea5feeddb67ec81646c8c438aef04bce98e01bac2cfd7943e72',
    },
    bpm: 140,
    downbeatS: 14.143,
    bars: 58,
    gainDb: -1.6,
    // The guitar's theme comes at bars 8 to 16 and 32 to 40.
    cues: { mixInBar: 0, dropBar: 8, mixOutBar: 40 },
  },
  {
    id: 'politicold',
    title: 'Politicold',
    artist: 'Severed Fifth',
    genre: 'Thrash metal',
    license: 'CC-BY-NC-4.0',
    sourceUrl:
      'https://freemusicarchive.org/music/Severed_Fifth/single/severedfifth-liberate-politicold/',
    original: {
      url: `${FMA}/Music_Manumit/Severed_Fifth/Severed_Fifth_-_Singles/Severed_Fifth_-_11_-_Politicold.mp3`,
      sha256: '231cfbfadf763bd80899e1cb4c72acd3db1278f304af0ea8c6b9b2eecb3d8e06',
    },
    bpm: 176,
    downbeatS: 24.043,
    bars: 66,
    gainDb: -3.1,
    // The riff, then the voice from bar 16 to 48. Counted at twice the tempo of its backbeat.
    cues: { mixInBar: 0, dropBar: 16, mixOutBar: 48 },
  },
  {
    id: 'used',
    title: 'Used',
    artist: 'Nihilore',
    genre: 'Metal',
    license: 'CC-BY-4.0',
    sourceUrl: 'https://www.nihilore.com/license',
    original: {
      url: 'https://www.nihilore.com/s/Used.mp3',
      sha256: '7e2b11c36d4c7627a34185e63c4812bb8fdd7088a0a830876a4c7666f7358526',
    },
    bpm: 175,
    downbeatS: 66.198,
    bars: 66,
    gainDb: -1.5,
    // The quiet part, then the wall of guitars from bar 16 to 48. Counted at twice the tempo of its backbeat.
    cues: { mixInBar: 0, dropBar: 16, mixOutBar: 48 },
  },
  {
    id: 'fearful',
    title: 'Fearful',
    artist: 'Hungry Lucy',
    genre: 'Electropop',
    license: 'CC-BY-NC-SA-3.0-US',
    sourceUrl: 'https://archive.org/details/HungryLucy_Glo',
    original: {
      url: `${ARCHIVE}/HungryLucy_Glo/1-07Fearful.mp3`,
      sha256: '1f83b44f3f6bce737c466e8026670fe51b6b60ba5bb76854ff3f3cdac6a5def6',
    },
    bpm: 125,
    downbeatS: 65.631,
    bars: 42,
    gainDb: -2.2,
    // The voice, the chorus from bar 8 to 16, and no voice from bar 20. It starts after a gap without drums, which would
    // leave a hole in the mix.
    cues: { mixInBar: 0, dropBar: 8, mixOutBar: 24 },
  },
  {
    id: '13-ghosts',
    title: '13 Ghosts II',
    artist: 'Nine Inch Nails',
    genre: 'Dark ambient',
    license: 'CC-BY-NC-SA-3.0-US',
    sourceUrl: 'https://freemusicarchive.org/music/Nine_Inch_Nails/Ghosts_I-IV/',
    original: {
      url: `${ARCHIVE}/nineinchnails_ghosts_I_IV/13_Ghosts_II_320kb.mp3`,
      sha256: 'ddd2db527911414f0a1e39f07cab19bcc7c4ec1e00155ca57f141f1e00e1f202',
    },
    bpm: 118,
    downbeatS: 34.469,
    bars: 58,
    gainDb: -1.5,
    // A piano over a pulse, which gets fuller up to bar 40.
    cues: { mixInBar: 0, dropBar: 16, mixOutBar: 40 },
  },
  {
    id: 'bust-this',
    title: 'Bust This Bust That',
    artist: 'Professor Kliq',
    genre: 'Big beat',
    license: 'CC-BY-NC-SA-3.0-US',
    sourceUrl:
      'https://freemusicarchive.org/music/Professor_Kliq/Bust_This_Bust_That/Bust_This_Bust_That/',
    original: {
      url: `${FMA}/Creative_Commons/Professor_Kliq/Bust_This_Bust_That/Professor_Kliq_-_03_-_Bust_This_Bust_That.mp3`,
      sha256: '0fc427204977ee970fd5202b8126975221ba322219893b2f626c336ed8c2e50d',
    },
    bpm: 115,
    downbeatS: 50.086,
    bars: 58,
    gainDb: -4.0,
    // The drums stop at bar 16, when the longest mix is over, and are back at 20. The hook starts at bar 24, and a deep
    // bass at 32.
    cues: { mixInBar: 0, dropBar: 24, mixOutBar: 40 },
  },
  {
    id: 'bad-sign',
    title: 'Bad Sign',
    artist: 'Brad Sucks',
    genre: 'Indie rock',
    license: 'CC-BY-SA-3.0',
    sourceUrl: 'https://freemusicarchive.org/music/Brad_Sucks/Out_Of_It/Bad_Sign/',
    original: {
      url: `${FMA}/Creative_Commons/Brad_Sucks/Out_Of_It/Brad_Sucks_-_04_-_Bad_Sign.mp3`,
      sha256: '7f9295b4580a2a53edf6278a2d6aee2d12238a21dcfcc497085f6788b38d187b',
    },
    bpm: 110,
    downbeatS: 7.697,
    bars: 56,
    gainDb: -3.0,
    // The verse, and the chorus from bar 28 to 36.
    cues: { mixInBar: 0, dropBar: 16, mixOutBar: 36 },
  },
  {
    id: 'consequences',
    title: 'Consequences',
    artist: 'Nihilore',
    genre: 'Dark electronic',
    license: 'CC-BY-4.0',
    sourceUrl: 'https://www.nihilore.com/license',
    original: {
      url: 'https://www.nihilore.com/s/Consequences.mp3',
      sha256: '23b1d5172292d185efd95014141d6c1b8da9bbb3ce987e7c0a2db78cc453161e',
    },
    bpm: 114,
    downbeatS: 33.978,
    bars: 58,
    gainDb: -1.5,
    // The hats stop at bar 16. Everything plays from bar 24 to 40.
    cues: { mixInBar: 0, dropBar: 24, mixOutBar: 40 },
  },
  {
    id: 'her-song',
    title: 'Her Song',
    artist: 'Hungry Lucy',
    genre: 'Trip hop',
    license: 'CC-BY-NC-SA-3.0-US',
    sourceUrl: 'https://archive.org/details/HungryLucy_Glo',
    original: {
      url: `${ARCHIVE}/HungryLucy_Glo/1-02HerSong.mp3`,
      sha256: 'bbb307fd26cc259ba2859ccb8e92a99f97bed779c7e56e694ead7f8ac4c249b0',
    },
    bpm: 120,
    downbeatS: 86.229,
    bars: 56,
    gainDb: -2.1,
    // The verse, then the chorus from bar 16 to 36. After that the drums stop, so a short mix has to be over by then.
    cues: { mixInBar: 0, dropBar: 16, mixOutBar: 28 },
  },
];
