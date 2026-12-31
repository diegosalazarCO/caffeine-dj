// What may lie in `public/demo-pads/`. A title is not enough: our remix of a song is called like the original, which must
// never be in there. Whoever adds a song writes it down here, and its credit into CREDITS.md.

/** The songs that the loops are cut from, by the `songId` of the pack. */
export const PAD_SONGS: Readonly<Record<string, string>> = {
  a9a0e6ee46: 'Night Owl',
  '51a8fbedc8': 'Her Song',
  '24706464a8': 'Discipline',
  c15c99b1e8: 'Never',
  '3c385b08ad': 'Todo de Cabeza',
  '2d8fe88bf6': '34 Ghosts IV',
  e2d65f2e41: '13 Ghosts II',
  '301cdc6f49': 'Fearful',
  '5b6c52b63c': 'Consequences',
  b79109dcd1: 'Bust This Bust That',
  '067f0126dc': 'Never (Harmonimix)',
  '17a217253d': 'Bad Sign',
  '7082c33098': 'Clay Heart',
  cd31de41f9: 'Besos (Harmonimix)',
  f678ffc627: '10 A.M.',
  e51f03f76d: 'Si Pudiera',
  c90ebeadbf: 'El Malo',
  eaee6cf78b: 'Politicold',
  eda1b8b15c: 'Used',
  '08dae9c028': 'Spell (the heavy riff)',
};

/** The sweeps and hits between them. They are computed, and belong to no song. */
export const PAD_EFFECTS: readonly string[] = [
  'ZZckxrSADdObKAX8',
  'K8cvkf5xnC79HxUG',
  'M6Wly9zbPisT1hvj',
  '5CTqAKxi73YZh3bk',
  'crqbM7LULoX-PORE',
  'SIU4-vxnb4JmrMxS',
  'LvtWgL9m-unffgxN',
  '4T3E9dDeXoTmTysM',
  '1gQx179Tj193dlVB',
  '0cUdGlPBKkUfYjLh',
  '11kSosLe4b1HrBEp',
  'I9-KK1oMUX22yhl3',
  'P5yvBITV9tCxuu6K',
  '-FPIz7DC1wCixORR',
  'QAbUT6i1Yp9Afni2',
  'e8uKhZe0w2NR_wXR',
];
