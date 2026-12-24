import { describe, expect, it } from 'vitest';
import { soundTrack } from './fake-tracks.ts';
import { seededRandom } from './lib/random.ts';
import { CHOSEN_SET, MOODS, sortByMood, type Mood } from './mood.ts';
import type { TrackProfile } from './profile.ts';
import type { Sound } from './track.ts';

interface Song {
  readonly name: string;
  readonly profile?: TrackProfile;
}

const song = (name: string, sound: Partial<Sound>): Song => ({ name, profile: soundTrack(sound) });

/** Songs of every kind, in a random but repeatable order. */
function library(count: number, seed = 1): Song[] {
  const random = seededRandom(seed);
  return Array.from({ length: count }, (_, i) =>
    song(`${seed}-${i}`, {
      energy: random(),
      glad: random(),
      electronic: random(),
      hypnotic: random(),
      heavy: random(),
      mellow: random(),
      soulful: random(),
      indie: random(),
    }),
  );
}

function moodsOf(songs: readonly Song[]): Map<string, Mood[]> {
  const moods = new Map(songs.map(({ name }) => [name, [] as Mood[]]));
  for (const [mood, tile] of sortByMood(songs))
    for (const { name } of tile) moods.get(name)!.push(mood);
  return moods;
}

describe('the mood of a song', () => {
  const typical: [Mood, string, Partial<Sound>][] = [
    ['hacker', 'dark synthwave', { electronic: 0.95, hypnotic: 0.9, glad: 0.1 }],
    ['underground', 'industrial techno', { electronic: 0.9, heavy: 0.9, glad: 0.2 }],
    ['heavy', 'thrash metal', { heavy: 1, mellow: 0.1, energy: 0.7, electronic: 0.1 }],
    ['training', 'hard techno', { energy: 0.95, mellow: 0.1, indie: 0.1, electronic: 0.9 }],
    ['party', 'a disco hit', { glad: 0.95, energy: 0.9, heavy: 0.1, mellow: 0.4 }],
    ['sunny', 'a ukulele song', { glad: 0.9, hypnotic: 0.05, heavy: 0.1, mellow: 0.7 }],
    ['indie', 'a band in a garage', { indie: 0.95, heavy: 0.6 }],
    ['melancholic', 'a sad piano', { glad: 0.05, energy: 0, mellow: 0.9, soulful: 0.2 }],
    ['late', 'a slow soul song', { mellow: 0.9, soulful: 0.95, energy: 0.3 }],
    ['chill', 'a calm guitar', { energy: 0.05, mellow: 0.95, heavy: 0.05, glad: 0.5 }],
  ];

  it.each(typical)('%s plays %s, in a library of every kind of song', (mood, name, sound) => {
    expect(moodsOf([...library(200), song(name, sound)]).get(name)).toContain(mood);
  });

  it('does not contradict the song: metal is never calm, and a lullaby never heavy', () => {
    const moods = moodsOf([
      ...library(200),
      song('metal', { heavy: 1, mellow: 0.05, energy: 0.9, glad: 0.4 }),
      song('lullaby', { heavy: 0.05, mellow: 0.95, energy: 0, glad: 0.4 }),
    ]);
    for (const calm of ['chill', 'late', 'melancholic'] as const)
      expect(moods.get('metal')).not.toContain(calm);
    for (const loud of ['heavy', 'training', 'party', 'underground'] as const)
      expect(moods.get('lullaby')).not.toContain(loud);
  });
});

describe('a library sorted into moods', () => {
  it.each([1, 3, 10, 500])('puts each of %i songs into one to three moods', (count) => {
    for (const moods of moodsOf(library(count)).values()) {
      expect(moods.length).toBeGreaterThanOrEqual(1);
      expect(moods.length).toBeLessThanOrEqual(3);
    }
  });

  it('lists every mood, even without songs', () => {
    expect([...sortByMood([]).keys()]).toEqual([...MOODS]);
  });

  it('leaves out songs that nobody has listened to yet', () => {
    const { sound: _, ...unheard } = soundTrack({});
    const songs: Song[] = [{ name: 'new' }, { name: 'only measured', profile: unheard }];
    expect([...moodsOf(songs).values()]).toEqual([[], []]);
  });

  it('keeps the order of the songs, and gives the same answer in any order', () => {
    const songs = library(100);
    for (const tile of sortByMood(songs).values())
      expect(tile).toEqual(songs.filter((each) => tile.includes(each)));
    const turned = moodsOf(songs.toReversed());
    for (const [name, moods] of moodsOf(songs)) expect(turned.get(name)).toEqual(moods);
  });

  it('does not call calm songs heavy because a library has nothing heavier', () => {
    const calm = library(100).map(({ name, profile }) =>
      song(name, {
        ...profile!.sound!,
        heavy: 0.2 * profile!.sound!.heavy,
        energy: 0.1,
        mellow: 0.8,
      }),
    );
    expect(sortByMood(calm).get('heavy')).toEqual([]);
    expect(sortByMood(calm).get('training')).toEqual([]);
  });

  it('does not let one mood take over a library in which half of the songs would fit it', () => {
    const metal = library(200, 2).map(({ name, profile }) => {
      const { heavy, mellow, ...rest } = profile!.sound!;
      return song(name, { ...rest, heavy: 0.8 + 0.2 * heavy, mellow: 0.4 * mellow });
    });
    const songs = [...library(200), ...metal];
    const heavy = sortByMood(songs).get('heavy')!;
    expect(heavy.length).toBeGreaterThan(0.15 * songs.length);
    expect(heavy.length).toBeLessThan(0.35 * songs.length);
  });

  it('hardly moves the 500 songs that were there when 50 more arrive', () => {
    const old = library(500);
    const before = moodsOf(old);
    const after = moodsOf([...old, ...library(50, 2)]);
    const moved = old.filter(({ name }) => `${before.get(name)}` !== `${after.get(name)}`);
    expect(moved.length).toBeLessThan(0.05 * old.length);
  });
});

it('puts every song of a chosen set in all the moods that it fits', () => {
  const calm = { energy: 0.1, mellow: 0.9, heavy: 0.1, glad: 0.1, soulful: 0.2, indie: 0.9 };
  const songs = [song('a', calm), song('b', calm), song('c', { heavy: 1, mellow: 0 })];
  const tiles = sortByMood(songs, CHOSEN_SET);
  for (const mood of ['indie', 'melancholic', 'chill'] as const)
    expect(tiles.get(mood)!.map(({ name }) => name)).toEqual(['a', 'b']);
  expect(tiles.get('heavy')!.map(({ name }) => name)).toEqual(['c']);
  expect(tiles.get('party')).toEqual([]);
});
