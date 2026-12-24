// Made-up songs and playlists. The names are chosen to be awkward: long, short, in many scripts.
import { REMIX_PREFIX, SECTION } from '../../core/wish.ts';
import { steadyTrack } from '../../core/fake-tracks.ts';
import type { Crate, Track } from '../../core/ports.ts';
import { profileOf, type TrackProfile } from '../../core/profile.ts';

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
/** Calm and sad, dark and loud, or bright and busy. Between them they fill every tile of the demo. */
const SOUNDS = {
  calm: {
    ...{ energy: 0.1, glad: 0.1, electronic: 0.2, hypnotic: 0.5 },
    ...{ heavy: 0.1, mellow: 0.9, soulful: 0.6, indie: 0.9 },
  },
  dark: {
    ...{ energy: 0.9, glad: 0.1, electronic: 0.9, hypnotic: 0.8 },
    ...{ heavy: 0.9, mellow: 0.1, soulful: 0.1, indie: 0.1 },
  },
  bright: {
    ...{ energy: 0.9, glad: 0.9, electronic: 0.5, hypnotic: 0.9 },
    ...{ heavy: 0.2, mellow: 0.4, soulful: 0.5, indie: 0.4 },
  },
};
const freeSong = (sound: keyof typeof SOUNDS, ...facts: Parameters<typeof song>): Track => {
  const track = song(...facts);
  return {
    ...track,
    profile: { ...track.profile!, sound: SOUNDS[sound] },
    credit: {
      license: track.id === 'toccata' ? 'CC0-1.0' : 'CC-BY-NC-SA-3.0-US',
      licenseUrl: 'https://creativecommons.org/licenses/by-nc-sa/3.0/us/',
      sourceUrl: `https://example.org/${track.id}`,
    },
  };
};

export const DEMO: Record<string, Track[]> = {
  famous: [
    freeSong('calm', 'rising-sun', 'House of the Rising Sun', 'The Porch Players', 118),
    freeSong('dark', 'toccata', 'Toccata and Fugue in D minor', 'Elena Marsh', 122),
    freeSong('bright', 'saints', 'When the Saints Go Marching In', 'Harbour Street Brass', 124.6),
    freeSong('dark', 'mountain-king', 'In the Hall of the Mountain King', 'Kelvin Row', 126),
    freeSong('calm', 'greensleeves', 'Greensleeves', 'Ana Duarte Trio', 121),
  ],
  long: [
    freeSong(
      'calm',
      'long-1',
      'Sometimes I Feel Like a Motherless Child, a Long Way from Home (Extended Midnight Version)',
      'The Very Reverend Bartholomew Featherstonehaugh and His Orchestra',
      118,
    ),
    freeSong(
      'dark',
      'long-2',
      'Donaudampfschifffahrtsgesellschaftskapitänswalzer in seventeen movements, opus 314',
      'Österreichisch-Ungarisches Kammerorchester der Vereinigten Bühnen',
      122,
    ),
  ],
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
  const sound = {
    energy: share(37),
    glad: share(53),
    electronic: share(71),
    hypnotic: share(29),
    heavy: share(43),
    mellow: share(83),
    soulful: share(61),
    indie: share(97),
  };
  return { ...track, profile: { ...track.profile!, integratedLufs: -20 + 14 * share(37), sound } };
}

/**
 * A downloaded playlist. The Mac has analysed the first ones of its songs. `from` is the number of the first,
 * and any two songs with another number have another name.
 */
export function playlist(name: string, count: number, { analysed = count, from = 0 } = {}): Crate {
  const id = name.toLowerCase().replaceAll(' ', '-');
  return {
    id,
    name,
    keepOrder: false,
    playlistUrl: `https://music.youtube.com/playlist?list=${encodeURIComponent(id)}`,
    tracks: Array.from({ length: count }, (_, i) => {
      const number = from + i;
      const round = Math.floor(number / TITLES.length);
      const title = TITLES[number % TITLES.length]! + (round ? `, part ${round + 1}` : '');
      const artist = ARTISTS[(number * 3) % ARTISTS.length]!;
      if (i >= analysed) return { id: `${id}-${i}`, title, artist };
      const bpm = 112 + ((number * 7) % 20);
      return soundsLike(song(`${id}-${i}`, title, artist, bpm), number);
    }),
  };
}

function library(...wanted: [name: string, count: number][]): Crate[] {
  let from = 0;
  return wanted.map(([name, count]) => {
    const crate = playlist(name, count, { from });
    from += count;
    return crate;
  });
}

/** As the Mac makes it: its parts have one tempo, and an order. */
function remix(name: string, parts: number): Crate {
  const id = `remix-${name.toLowerCase().replaceAll(/[ ,]+/g, '-')}`;
  const tracks = Array.from({ length: parts }, (_, i) =>
    soundsLike(song(`${id}-${i}`, `${name}, part ${i + 1}`, 'caffeine-dj', 104), i),
  );
  return { id, name: REMIX_PREFIX + name, keepOrder: true, tracks };
}

const SMALL: [string, number][] = [
  ['Friday Night', 48],
  ['Sunday Kitchen', 23],
  ['Run', 112],
];
const MANY = library(
  ...SMALL,
  ['Songs my sister sent me when I moved to another city', 9],
  ['日曜日の朝ごはん', 17],
  ['موسيقى الصباح', 31],
  ['Музыка для долгой дороги домой', 64],
  ['สุขสันต์วันหยุด', 12],
  ['रविवार की सुबह', 1],
  ['Donaudampfschifffahrtsgesellschaftskapitänsliste', 26],
  ['Vallenato, cumbia & salsa', 204],
  ['Old Tapes', 5],
);
// A folder that no download has filled.
MANY.push({ ...MANY.pop()!, playlistUrl: undefined });
// YouTube makes this one up as it goes.
MANY.unshift({ ...playlist('My Mix', 50, { from: 552 }), isMix: true });

/** Bright and never heavy, as the owner's are: some moods have nothing in there. */
const latin = (crate: Crate): Crate => ({
  ...crate,
  tracks: crate.tracks.map((track) => {
    const { sound, ...profile } = track.profile!;
    const { glad, heavy, hypnotic } = sound!;
    const bright = { glad: 0.6 + 0.4 * glad, heavy: 0.3 * heavy, hypnotic: 0.4 * hypnotic };
    return { ...track, profile: { ...profile, sound: { ...sound!, ...bright } } };
  }),
});

export const LIBRARIES: Record<string, Crate[]> = {
  one: library(['Friday Night', 48]),
  small: library(...SMALL),
  /** With the playlists of the section. */
  latina: library(
    ...SMALL,
    [`${SECTION.prefix}Canción del verano`, 44],
    [`${SECTION.prefix}Fin de año en casa`, 103],
    [`${SECTION.prefix}Para cocinar bailando`, 119],
  ).map((crate) => (crate.name.startsWith(SECTION.prefix) ? latin(crate) : crate)),
  /** With what the Remixer plays. */
  remixes: [
    ...library(...SMALL, [`${SECTION.prefix}Fin de año en casa`, 103]),
    remix('Navidad con reggaetón', 4),
    remix('Navidad con reggaetón 2', 4),
    remix('Rock into metalcore', 3),
  ],
  /** With the live Remixer as well. */
  live: library(...SMALL),
  many: MANY,
  empty: [],
  /** The Mac has heard 5 of its songs, too few for every mood. */
  fresh: [playlist('Friday Night', 340, { analysed: 5 })],
  /** 5,012 songs. */
  huge: library(
    ['Everything', 1112],
    ...Array.from({ length: 39 }, (_, i): [string, number] => [`Mixtape ${i + 1}`, 100]),
  ),
};
