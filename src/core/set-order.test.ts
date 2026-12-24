import { describe, expect, it } from 'vitest';
import { steadyTrack } from './fake-tracks.ts';
import { seededRandom } from './lib/random.ts';
import type { Genre } from './genre.ts';
import type { TrackProfile } from './profile.ts';
import { chooseNext, mixesWell, type Choice } from './set-order.ts';
import { matchTempo } from './tempo.ts';
import type { Sound } from './track.ts';

interface Song {
  readonly title: string;
  readonly profile?: TrackProfile;
}
const song = (title: string, profile?: TrackProfile): Song => ({
  title,
  ...(profile && { profile }),
});
const key = (camelot: string) => ({ camelot, confidence: 1 });
const live = steadyTrack(120, { key: key('8A') });

const START = { before: [live], turn: 0, restOf: () => 1, chanceOf: () => 1 };

/** How often each song is chosen, from 0 to 1. */
function shares(songs: readonly Song[], choice: Partial<Choice<Song>> = {}) {
  const random = seededRandom(1);
  const count = Object.fromEntries(songs.map(({ title }) => [title, 0]));
  for (let i = 0; i < 2000; i++)
    count[chooseNext(songs, { ...START, random, ...choice }).title]! += 1 / 2000;
  return count;
}

describe('a song that overlaps well', () => {
  it('is about as welcome as another, with a mild preference for less stretch', () => {
    const { same, faster, half } = shares([
      song('same', steadyTrack(120)),
      song('faster', steadyTrack(126)),
      song('half', steadyTrack(60)),
    ]);
    expect(same).toBeCloseTo(half!, 1);
    expect(faster).toBeLessThan(same!);
    expect(faster).toBeGreaterThan(same! / 2);
  });

  it.each([
    ['clashes', steadyTrack(120, { key: key('2A') })],
    ['has to be stretched by 8 %', steadyTrack(130)],
    ['has another metre', steadyTrack(120, { beatsPerBar: 3 })],
    ['has no clear beat', steadyTrack(120, { confidence: 0.2 })],
    ['nobody has analysed', undefined],
  ])('comes before one that %s', (_, profile) => {
    const songs = [song('bad', profile), song('good', steadyTrack(124))];
    expect(shares(songs)).toMatchObject({ good: expect.closeTo(1), bad: 0 });
    expect(mixesWell(live, profile)).toBe(false);
  });

  it('waits when the artist was heard a short while ago and another one is as good', () => {
    const songs = [song('again', steadyTrack(120)), song('other', steadyTrack(126))];
    const restOf = ({ title }: Song) => (title === 'again' ? 0.9 : 1);
    expect(shares(songs, { restOf })).toMatchObject({ again: 0 });
  });

  it('comes more often when its artist has to', () => {
    const songs = [song('often', steadyTrack(120)), song('other', steadyTrack(120))];
    const chanceOf = ({ title }: Song) => (title === 'often' ? 3 : 1);
    expect(shares(songs, { chanceOf })).toMatchObject({ often: expect.closeTo(0.75, 1) });
  });
});

describe('a journey', () => {
  const of = (genre: Genre) => ({ ...steadyTrack(120), genre });
  const [rock, house] = [of('rock'), of('house')];

  it('stays in a genre for three songs, and then leaves it after one of two', () => {
    const songs = [song('rock', rock), song('house', house)];
    const stays = (...before: TrackProfile[]) => shares(songs, { before }).rock;
    expect(stays(rock)).toBeCloseTo(1);
    expect(stays(rock, house, rock, rock)).toBeCloseTo(1);
    expect(stays(house, rock, rock, rock)).toBeCloseTo(0.5, 1);
  });

  it('would rather leave early, or stay, than play a song that does not fit', () => {
    const misfit = { ...rock, grid: steadyTrack(95).grid };
    const early = shares([song('rock', misfit), song('house', house)], { before: [rock] });
    expect(early.house).toBeCloseTo(1);
    const late = [song('rock', rock), song('house', { ...misfit, genre: 'house' as const })];
    expect(shares(late, { before: [rock, rock, rock] }).rock).toBeCloseTo(1);
  });

  it('lets the energy rise for eight songs and fall for eight, in small steps', () => {
    const full = (energy: number) => steadyTrack(120, { sound: { energy } as Sound });
    const songs = [0.2, 0.4, 0.6, 0.8].map((energy) => song(`${energy}`, full(energy)));
    const at = (turn: number) => shares(songs, { before: [full(0.5)], turn });
    for (const [turn, along, against] of [
      [0, '0.6', '0.4'],
      [7, '0.6', '0.4'],
      [8, '0.4', '0.6'],
      [15, '0.4', '0.6'],
      [16, '0.6', '0.4'],
    ] as const) {
      expect(at(turn)[along], `song ${turn}`).toBeGreaterThan(0.7);
      expect(at(turn)[against], `song ${turn}`).toBeLessThan(0.1);
    }
  });
});

describe('without a good neighbour', () => {
  it('takes the least bad one of those that overlap', () => {
    const songs = [
      song('cut', steadyTrack(95, { key: key('8A') })),
      song('both', steadyTrack(131, { key: key('2A') })),
      song('sour', steadyTrack(121, { key: key('2A') })),
      song('stretched', steadyTrack(131, { key: key('8A') })),
    ];
    expect(shares(songs)).toMatchObject({ sour: expect.closeTo(1) });
    expect(shares(songs.toSpliced(2, 1))).toMatchObject({ stretched: expect.closeTo(1) });
    expect(shares(songs.slice(0, 2))).toMatchObject({ both: expect.closeTo(1) });
  });

  it('goes where many others can follow when nothing overlaps', () => {
    const songs = [
      song('loner', steadyTrack(80)),
      ...[95, 97, 99].map((bpm) => song(`${bpm}`, steadyTrack(bpm))),
      song('unknown'),
    ];
    const { loner, unknown } = shares(songs);
    expect([loner, unknown]).toEqual([0, 0]);
  });

  it('goes anywhere when no song has followers', () => {
    const songs = Array.from({ length: 40 }, (_, i) =>
      song(`${i}`, steadyTrack(120, { confidence: 0 })),
    );
    const share = Object.values(shares(songs));
    expect(Math.min(...share)).toBeGreaterThan(0);
    expect(Math.max(...share)).toBeLessThan(0.1);
  });

  it('takes a clashing key rather than the same artist twice in a row, but no cut', () => {
    const restOf = ({ title }: Song) => (title === 'again' ? 0 : 1);
    const again = song('again', steadyTrack(120));
    const sour = song('sour', steadyTrack(121, { key: key('2A') }));
    const cut = song('cut', steadyTrack(95));
    expect(shares([again, sour, cut], { restOf })).toMatchObject({ sour: expect.closeTo(1) });
    expect(shares([again, cut], { restOf })).toMatchObject({ again: expect.closeTo(1) });
    // An artist who has rested for a while may come back a little early, also with a stretch that nobody hears.
    const soon = [song('soon', steadyTrack(126)), sour];
    const { soon: share } = shares(soon, { restOf: ({ title }) => (title === 'soon' ? 0.6 : 1) });
    expect(share).toBeCloseTo(1);
  });

  it('lets an artist rest when nothing overlaps, too', () => {
    const songs = [song('again', steadyTrack(95)), song('other', steadyTrack(80))];
    const restOf = ({ title }: Song) => (title === 'again' ? 0 : 1);
    expect(shares(songs, { restOf })).toMatchObject({ again: 0 });
    expect(shares(songs, { restOf, before: [] })).toMatchObject({ again: 0 });
  });
});

describe('the first song', () => {
  it('is any that has been analysed, or any at all', () => {
    const [a, b, unknown] = [
      song('a', steadyTrack(80)),
      song('b', steadyTrack(150)),
      song('unknown'),
    ];
    const first = shares([a, unknown, b], { before: [] });
    expect(first).toMatchObject({ unknown: 0, a: expect.closeTo(0.5, 1) });
    const early = shares([unknown, song('other')], { before: [] });
    expect(early).toMatchObject({ unknown: expect.closeTo(0.5, 1) });
  });
});

describe('a whole night', () => {
  /** Tempos and keys all over the place. */
  const library = (size: number, random: () => number, bpmOf = () => 60 + random() * 120) =>
    Array.from({ length: size }, (_, i) =>
      song(
        `${i}`,
        steadyTrack(bpmOf(), {
          sound: { energy: random() } as Sound,
          key: key(`${1 + Math.floor(random() * 12)}${random() < 0.5 ? 'A' : 'B'}`),
        }),
      ),
    );
  function night(songs: readonly Song[], length: number, random: () => number) {
    const left = [...songs];
    const played: Song[] = [];
    while (played.length < length) {
      const before = played.map(({ profile }) => profile);
      const next = chooseNext(left, { ...START, before, turn: played.length, random });
      left.splice(left.indexOf(next), 1);
      played.push(next);
    }
    return played.map(({ profile }) => profile!);
  }
  const mean = (values: number[]) => values.reduce((a, b) => a + b) / values.length;
  const overlapping = (played: TrackProfile[]) =>
    mean(
      played.slice(1).map((next, i) => (matchTempo(played[i]!.grid.bpm, next.grid.bpm) ? 1 : 0)),
    );
  /** Half and double time count as the same. */
  const temposIn = (played: TrackProfile[]) =>
    new Set(played.map(({ grid }) => Math.floor(8 * (Math.log2(grid.bpm) % 1)))).size;
  const keysIn = (played: TrackProfile[]) =>
    new Set(played.map(({ key }) => parseInt(key!.camelot))).size;
  const nights = (size: number, length: number) =>
    Array.from({ length: 12 }, (_, seed) => {
      const random = seededRandom(seed);
      return night(library(size, random), length, random);
    });

  // Always taking the closest song reached the shares on the right, and so many come by chance: 0.28.
  it.each([
    [20, 0.85],
    [50, 0.89],
    [200, 0.92],
  ])('overlaps as often as the closest neighbours did, with all of %i songs', (size, closest) => {
    expect(mean(nights(size, size).map(overlapping))).toBeGreaterThan(closest - 0.05);
  });

  it('travels through tempos and keys in a big library, and still overlaps', () => {
    const played = nights(5000, 50);
    expect(mean(played.map(overlapping))).toBeGreaterThan(0.98);
    // The closest neighbours stayed in about one of the eight parts of an octave for all 50 songs.
    expect(mean(played.map(temposIn))).toBeGreaterThan(3);
    expect(mean(played.map(keysIn))).toBeGreaterThan(5);
  });

  it('overlaps in a wish of two rare moods that have little in common', () => {
    const played = Array.from({ length: 12 }, (_, seed) => {
      const random = seededRandom(seed);
      const slow = library(30, random, () => 70 + 20 * random());
      const fast = library(30, random, () => 120 + 35 * random());
      return night([...slow, ...fast], 60, random);
    });
    expect(mean(played.map(overlapping))).toBeGreaterThan(0.93);
    expect(mean(played.map(keysIn))).toBe(12);
  });

  it('is another one every time, and the same with the same random numbers', () => {
    const songs = library(300, seededRandom(1));
    const played = [7, 8, 7].map((seed) => night(songs, 20, seededRandom(seed)));
    expect(played[1]).not.toEqual(played[0]);
    expect(played[2]).toEqual(played[0]);
  });
});
