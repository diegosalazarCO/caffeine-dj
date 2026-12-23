// Made-up songs and playlists. The names are chosen to be awkward: long, short, in many scripts.
import { steadyTrack } from '../../core/fake-tracks.ts';
import type { Crate, Track } from '../../core/ports.ts';
import { profileOf, type TrackProfile } from '../../core/track.ts';

export const analysisOf = (bpm: number) => steadyTrack(bpm, { bars: 96 });

const profiles = new Map<number, TrackProfile>();
/** Working one out for each of 5,000 songs would take a while. */
function profileFor(bpm: number): TrackProfile {
  const profile = profiles.get(bpm) ?? profileOf(analysisOf(bpm));
  profiles.set(bpm, profile);
  return profile;
}
const song = (id: string, title: string, artist: string, bpm: number): Track => ({
  id,
  title,
  artist,
  profile: profileFor(bpm),
});
const freeSong = (...facts: Parameters<typeof song>): Track => ({
  ...song(...facts),
  credit: {
    license: facts[0] === 'toccata' ? 'CC0-1.0' : 'CC-BY-4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sourceUrl: `https://example.org/${facts[0]}`,
  },
});

export const DEMO: Record<string, Track[]> = {
  famous: [
    freeSong('rising-sun', 'House of the Rising Sun', 'The Porch Players', 118),
    freeSong('toccata', 'Toccata and Fugue in D minor', 'Elena Marsh', 122),
    freeSong('saints', 'When the Saints Go Marching In', 'Harbour Street Brass', 124.6),
    freeSong('mountain-king', 'In the Hall of the Mountain King', 'Kelvin Row', 126),
    freeSong('greensleeves', 'Greensleeves', 'Ana Duarte Trio', 121),
  ],
  long: [
    freeSong(
      'long-1',
      'Sometimes I Feel Like a Motherless Child, a Long Way from Home (Extended Midnight Version)',
      'The Very Reverend Bartholomew Featherstonehaugh and His Orchestra',
      118,
    ),
    freeSong(
      'long-2',
      'Donaudampfschifffahrtsgesellschaftskapitänswalzer in seventeen movements, opus 314',
      'Österreichisch-Ungarisches Kammerorchester der Vereinigten Bühnen',
      122,
    ),
  ],
  empty: [],
};

const TITLES = [
  ...['Harbour Lights', 'Slow Train to Lisbon', 'Paper Boats', 'Copper Moon', 'Second Coffee'],
  ...[
    'The Last Tram Home',
    'Velvet Static',
    'Morning in Cartagena',
    'Tin Roof Rain',
    'Neon Garden',
  ],
  ...[
    'Una noche más en la ciudad que nunca duerme (En vivo desde el Teatro Colón)',
    '夜明けの電車',
  ],
];
const ARTISTS = [
  ...['Marta Quill', 'The Night Porters', 'Oluwaseun & Friends', 'Kelvin Row', 'Señora Bruma'],
  ...['Die Stadtmusikanten', 'Ana Duarte Trio'],
];

/** Any two songs sound different, or they could not be sorted into moods. */
function soundsLike(track: Track, i: number): Track {
  const share = (step: number) => ((i * step) % 101) / 100;
  const sound = { energy: share(37), brightness: share(53), drive: share(71) };
  return { ...track, profile: { ...track.profile!, integratedLufs: -20 + 14 * share(37), sound } };
}

/** A downloaded playlist. Every song in it is another one. The Mac has analysed the first ones. */
export function playlist(name: string, count: number, analysed = count): Crate {
  const id = name.toLowerCase().replaceAll(' ', '-');
  return {
    id,
    name,
    keepOrder: false,
    playlistUrl: `https://music.youtube.com/playlist?list=${encodeURIComponent(id)}`,
    tracks: Array.from({ length: count }, (_, i) => {
      const round = Math.floor(i / TITLES.length);
      const title = TITLES[i % TITLES.length]! + (round ? `, part ${round + 1}` : '');
      const artist = ARTISTS[(i * 3 + name.charCodeAt(name.length - 1)) % ARTISTS.length]!;
      if (i >= analysed) return { id: `${id}-${i}`, title, artist };
      return soundsLike(song(`${id}-${i}`, title, artist, 112 + ((i * 7) % 20)), i);
    }),
  };
}

const SMALL = [playlist('Friday Night', 48), playlist('Sunday Kitchen', 23), playlist('Run', 112)];
/** The last one is a folder that no download has filled. */
const MANY: Crate[] = [
  ...SMALL,
  playlist('Songs my sister sent me when I moved to another city', 9),
  playlist('日曜日の朝ごはん', 17),
  playlist('موسيقى الصباح', 31),
  playlist('Музыка для долгой дороги домой', 64),
  playlist('สุขสันต์วันหยุด', 12),
  playlist('रविवार की सुबह', 1),
  playlist('Donaudampfschifffahrtsgesellschaftskapitänsliste', 26),
  playlist('Vallenato, cumbia & salsa', 204),
  { id: 'old-tapes', name: 'Old Tapes', keepOrder: false, tracks: playlist('Old Tapes', 5).tracks },
];

export const LIBRARIES: Record<string, Crate[]> = {
  one: SMALL.slice(0, 1),
  small: SMALL,
  many: MANY,
  empty: [],
  /** The Mac has heard 5 of its songs, too few for every mood. */
  fresh: [playlist('Friday Night', 340, 5)],
  /** 5,012 songs. */
  huge: [
    playlist('Everything', 1112),
    ...Array.from({ length: 39 }, (_, i) => playlist(`Mixtape ${i + 1}`, 100)),
  ],
};
