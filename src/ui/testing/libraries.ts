// Made-up songs and playlists. The names are chosen to be awkward: long, short, in many scripts.
import { steadyTrack } from '../../core/fake-tracks.ts';
import type { Crate, Track } from '../../core/ports.ts';
import { profileOf } from '../../core/track.ts';

export const analysisOf = (bpm: number) => steadyTrack(bpm, { bars: 96 });

const song = (id: string, title: string, artist: string, bpm: number): Track => ({
  id,
  title,
  artist,
  profile: profileOf(analysisOf(bpm)),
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

/** A downloaded playlist. Every song in it is another one. */
export function playlist(name: string, count: number): Crate {
  const id = name.toLowerCase().replaceAll(' ', '-');
  return {
    id,
    name,
    keepOrder: false,
    playlistUrl: `https://music.youtube.com/playlist?list=${encodeURIComponent(id)}`,
    tracks: Array.from({ length: count }, (_, i) => {
      const round = Math.floor(i / TITLES.length);
      const title = TITLES[i % TITLES.length]! + (round ? `, part ${round + 1}` : '');
      return song(`${id}-${i}`, title, ARTISTS[(i * 3) % ARTISTS.length]!, 112 + ((i * 7) % 20));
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
  huge: [
    playlist('Everything', 500),
    ...Array.from({ length: 39 }, (_, i) => playlist(`Mixtape ${i + 1}`, 3 + ((i * 11) % 60))),
  ],
};
