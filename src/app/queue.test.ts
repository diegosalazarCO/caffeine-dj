import { describe, expect, it } from 'vitest';
import { steadyTrack } from '../core/fake-tracks.ts';
import { seededRandom } from '../core/lib/random.ts';
import type { Track } from '../core/ports.ts';
import { mixesWell } from '../core/set-order.ts';
import { Queue } from './queue.ts';

const song = (id: string, bpm = 120): Track => ({ id, title: id, profile: steadyTrack(bpm) });
const [a, b, c] = [song('a'), song('b'), song('c')];

const findIn =
  (tracks: readonly Track[]) =>
  ({ id }: Track) =>
    tracks.find((track) => track.id === id);

function queueOf(tracks: Track[], { inOrder = true, random = (): number => 0 } = {}) {
  const queue = new Queue(random);
  queue.open(tracks, inOrder);
  const take = (count: number) => Array.from({ length: count }, () => queue.take()?.track.id);
  const coming = () => queue.coming.map(({ id }) => id);
  return { queue, take, coming };
}

describe('Queue', () => {
  it('plays the crate over and over', () => {
    expect(queueOf([a, b, c]).take(5)).toEqual(['a', 'b', 'c', 'a', 'b']);
    expect(queueOf([a]).take(2)).toEqual(['a', 'a']);
  });

  it('plays tapped tracks first, in tap order, and does not repeat them in the same round', () => {
    const { queue, take } = queueOf([a, b, c]);
    take(1);
    queue.tap(c);
    queue.tap(song('x'));
    expect(take(4)).toEqual(['c', 'x', 'b', 'a']);
  });

  it('goes back to the chosen order once a round with a tap is over', () => {
    const { queue, take } = queueOf([a, b, c]);
    take(1);
    queue.tap(c);
    expect(take(8)).toEqual(['c', 'b', 'a', 'b', 'c', 'a', 'b', 'c']);
  });

  it('counts two taps on a waiting track once', () => {
    const { queue, take } = queueOf([a, b]);
    take(1);
    queue.tap(c);
    queue.tap(c);
    expect(take(2)).toEqual(['c', 'b']);
  });

  it('puts a replaced track back in its place', () => {
    const { queue, take } = queueOf([a, b, c]);
    take(1);
    queue.putBack(queue.take()!);
    queue.tap(c);
    expect(take(2)).toEqual(['c', 'b']);
  });

  it('keeps a tapped track first in line when it is put back', () => {
    const { queue, take } = queueOf([a]);
    queue.tap(b);
    const turn = queue.take()!;
    queue.tap(c);
    queue.putBack(turn);
    expect(take(3)).toEqual(['b', 'c', 'a']);
  });

  it('skips files that failed, until they are tapped', () => {
    const { queue, take } = queueOf([a, b]);
    queue.markFailed(queue.take()!);
    expect(take(2)).toEqual(['b', 'b']);
    queue.tap(a);
    expect(take(1)).toEqual(['a']);
  });

  it('has nothing to offer from an empty or a broken crate', () => {
    expect(queueOf([]).take(1)).toEqual([undefined]);
    const { queue, take } = queueOf([a]);
    queue.markFailed(queue.take()!);
    expect(take(1)).toEqual([undefined]);
  });
});

describe('no track follows itself', () => {
  it('when it is tapped just before the songs start again', () => {
    const { queue, take } = queueOf([a, b, c]);
    take(3);
    queue.tap(a);
    expect(take(5)).toEqual(['a', 'b', 'c', 'a', 'b']);
  });

  it('when the songs are chosen again after it was taken', () => {
    const { queue, take } = queueOf([a, b, c]);
    take(2);
    queue.open([b, c, a], true);
    expect(take(1)).toEqual(['c']);
  });

  it('when a file that failed came between', () => {
    const { queue, take } = queueOf([a, b]);
    take(1);
    queue.tap(a);
    take(1);
    queue.tap(c);
    queue.markFailed(queue.take()!);
    expect(take(1)).toEqual(['b']);
  });
});

describe('the plan', () => {
  const library = (count: number, random: () => number) =>
    Array.from({ length: count }, (_, i) => song(`${i}`, 80 + 80 * random()));

  it('has at most fifty songs, and reaches as far as it can in a small library', () => {
    const { coming } = queueOf(library(300, seededRandom(1)), { inOrder: false });
    expect(coming().length).toBeGreaterThanOrEqual(15);
    expect(coming().length).toBeLessThanOrEqual(50);
    const small = queueOf([a, b, c], { inOrder: false });
    expect(small.coming()).toHaveLength(3);
  });

  it('is what plays, also where nothing goes well with the song before', () => {
    // So few artists that the best song often has to rest.
    const songs = library(100, seededRandom(1)).map((track, i) => ({
      ...track,
      artist: `${i % 9}`,
    }));
    const { coming, take } = queueOf(songs, { inOrder: false, random: seededRandom(2) });
    for (let i = 0; i < 80; i++) {
      const [next, ...later] = coming();
      expect(take(1)).toEqual([next]);
      expect(coming().slice(0, later.length)).toEqual(later);
    }
  });

  it('stays while songs and profiles arrive, and only loses what has vanished', () => {
    const songs = library(100, seededRandom(1));
    const { queue, coming } = queueOf(songs, { inOrder: false, random: seededRandom(2) });
    queue.tap(songs[7]!);
    queue.tap(songs[8]!);
    const planned = coming();
    const [gone, changed] = [[planned[1]!, planned[3]!], planned[5]!];
    const now = songs
      .filter(({ id }) => !gone.includes(id))
      .map((track) => (track.id === changed ? { ...track, profile: steadyTrack(200) } : track))
      .concat(library(50, seededRandom(3)).map((track) => ({ ...track, id: `new ${track.id}` })));
    queue.update(now, findIn(now));
    const expected = planned.filter((id) => !gone.includes(id));
    expect(coming().slice(0, expected.length)).toEqual(expected);
    // Whoever takes it gets what is known now.
    expect(queue.coming[3]!.profile!.grid.bpm).toBe(200);
  });

  it('has a song once when the names tell that two of its files are the same', () => {
    const songs = library(20, seededRandom(1));
    const { queue, coming } = queueOf(songs, { inOrder: false, random: seededRandom(2) });
    queue.tap(songs[7]!);
    const [tapped, second, , fourth] = coming();
    const twins = new Map([
      [second, tapped],
      [coming()[9], fourth],
    ]);
    const expected = coming().filter((id) => !twins.has(id));
    const now = songs.map((track) => ({ ...track, songId: twins.get(track.id) ?? track.id }));
    queue.update(now, findIn(now));
    expect(coming()).toEqual(expected);
  });

  it('begins with a song that goes with the one that was tapped', () => {
    const songs = [100, 101, 102, 140, 141, 142].map((bpm) => song(`${bpm}`, bpm));
    const { queue, take, coming } = queueOf(songs, { inOrder: false });
    expect(coming()).toEqual(['100', '101', '102', '140', '141', '142']);
    take(1);
    queue.tap(song('tapped', 139));
    expect(take(1)).toEqual(['tapped']);
    expect(coming()).toEqual(['140', '141', '142', '101', '102', '100']);
  });

  it('stays as it is when that goes with nothing', () => {
    const { queue, take, coming } = queueOf(library(300, seededRandom(1)), {
      inOrder: false,
      random: seededRandom(2),
    });
    const planned = coming();
    queue.tap({ ...song('waltz'), profile: steadyTrack(120, { beatsPerBar: 3 }) });
    take(1);
    expect(coming().slice(0, planned.length)).toEqual(planned);
  });

  it('keeps its songs when it has to begin further down', () => {
    const { queue, take, coming } = queueOf(library(300, seededRandom(1)), {
      inOrder: false,
      random: seededRandom(2),
    });
    const planned = coming();
    const [first, ...others] = queue.coming;
    const { profile } = others.find((other) => !mixesWell(other.profile, first!.profile))!;
    queue.tap({ ...song('tapped'), ...(profile && { profile }) });
    take(1);
    expect(coming()).not.toEqual(planned);
    expect(coming().toSorted()).toEqual(planned.toSorted());
  });

  it('goes on from what was tapped', () => {
    const songs = Array.from({ length: 40 }, (_, i) => song(`${i}`, i < 20 ? 100 : 140));
    const { queue, coming } = queueOf([], { inOrder: false });
    queue.tap(song('tapped', 139));
    queue.open(songs, false);
    expect(coming().slice(0, 3)).toEqual(['tapped', '20', '21']);
  });

  it('is made anew when none of it goes with the song before, but others do', () => {
    const [slow, fast] = [100, 140].map((bpm) =>
      Array.from({ length: 40 }, (_, i) => song(`${bpm}-${i}`, bpm)),
    );
    const { queue, take } = queueOf([...slow!, ...fast!], { inOrder: false });
    take(1);
    queue.tap(song('tapped', 139));
    take(1);
    expect(queue.coming.slice(0, 10).every(({ profile }) => profile!.grid.bpm === 140)).toBe(true);
  });

  it('begins with songs that have been analysed by the time they are needed', () => {
    const songs = Array.from({ length: 60 }, (_, i) => ({ id: `${i}`, title: `${i}` }));
    const { queue, take } = queueOf(songs, { inOrder: false });
    take(1);
    const now = songs.map((track, i) => (i % 9 ? track : song(track.id)));
    queue.update(now, findIn(now));
    take(1);
    const taken = Array.from({ length: 5 }, () => queue.take()!.track);
    expect(taken.every(({ profile }) => profile)).toBe(true);
  });

  /** How many songs pass between two by the same artist, up to 9. */
  function gapsIn(artists: readonly (string | undefined)[]) {
    return artists.map((artist, i) => {
      const before = artists.slice(0, i).lastIndexOf(artist);
      return before < 0 ? 9 : Math.min(9, i - before - 1);
    });
  }

  it('lets an artist rest for eight songs', () => {
    const songs = Array.from({ length: 200 }, (_, i) => ({ ...song(`${i}`), artist: `${i % 20}` }));
    const { queue } = queueOf(songs, { inOrder: false, random: seededRandom(4) });
    const artists = Array.from({ length: 60 }, () => queue.take()!.track.artist);
    expect(Math.min(...gapsIn(artists))).toBeGreaterThanOrEqual(8);
  });

  it('spreads three artists with 40 % of the songs over the whole night', () => {
    const together: number[] = [];
    const bigInTheEnd: number[] = [];
    for (let seed = 0; seed < 5; seed++) {
      const random = seededRandom(seed);
      const songs = library(300, random).map((track, i) => ({
        ...track,
        // Now and then with a guest, in one of the ways in which these fields are written.
        artist:
          i % 10 < 4
            ? `The Big ${i % 3}${['', ` & Guest ${i}`, `, Guest ${i}`][i % 7] ?? ''}`
            : `Small ${i % 90}`,
      }));
      const { queue } = queueOf(songs, { inOrder: false, random });
      const played = songs.map(() => queue.take()!.track.artist!.split(/ &|,/)[0]!);
      together.push(...gapsIn(played).map((gap) => (gap === 0 ? 1 : 0)));
      bigInTheEnd.push(
        ...played.slice(200).map((artist) => (artist.startsWith('The Big') ? 1 : 0)),
      );
    }
    const mean = (values: number[]) => values.reduce((a, b) => a + b) / values.length;
    // By chance it would be 0.05.
    expect(mean(together)).toBeLessThan(0.025);
    // With a rest alone they pile up at the end, to 0.53.
    expect(mean(bigInTheEnd)).toBeLessThan(0.48);
  });

  it('is no harder on a library of a single artist', () => {
    const songs = library(100, seededRandom(1)).map((track) => ({ ...track, artist: 'The Band' }));
    const { take } = queueOf(songs, { inOrder: false, random: seededRandom(2) });
    expect(new Set(take(100)).size).toBe(100);
  });
});

describe('no song comes twice before all have been heard', () => {
  const songs = Array.from({ length: 100 }, (_, i) => song(`${i}`, 90 + (i % 20)));

  it('and then none that was heard a short while ago', () => {
    const { take } = queueOf(songs, { inOrder: false, random: seededRandom(1) });
    const played = take(300);
    for (let round = 0; round < 3; round++)
      expect(new Set(played.slice(100 * round, 100 * (round + 1))).size).toBe(100);
    for (const [i, id] of played.entries())
      expect(played.slice(Math.max(0, i - 49), i)).not.toContain(id);
  });

  it('and a song that was put back or did not play does not count', () => {
    const played = (retries: number) => {
      const { queue, take } = queueOf(songs, { inOrder: false, random: seededRandom(1) });
      const ids: (string | undefined)[] = [];
      for (let i = 0; i < 200; i++) {
        for (let retry = 0; retry < retries; retry++) queue.putBack(queue.take()!);
        ids.push(...take(1));
      }
      return ids;
    };
    expect(played(5)).toEqual(played(0));
  });

  it('and none comes back after a single other song because it goes with it', () => {
    for (let seed = 0; seed < 20; seed++) {
      const random = seededRandom(seed);
      const mood = Array.from({ length: 20 }, (_, i) => song(`${i}`, 80 + 80 * random()));
      const played = queueOf(mood, { inOrder: false, random }).take(150);
      for (const [i, id] of played.entries())
        expect(played.slice(Math.max(0, i - 2), i), `song ${i} of set ${seed}`).not.toContain(id);
    }
  });

  it('also when the wish changes on the way', () => {
    const random = seededRandom(9);
    const { queue, take } = queueOf(songs, { inOrder: false, random });
    const heard = new Set<string>();
    let pool = songs;
    for (let turn = 0; turn < 200; turn++) {
      if (turn % 7 === 0) {
        const from = Math.floor(random() * 20);
        queue.open((pool = songs.slice(from, from + 20)), false);
      }
      const isNewLeft = pool.some(({ id }) => !heard.has(id));
      const [id] = take(1);
      expect(heard.has(id!)).toBe(!isNewLeft);
      heard.add(id!);
    }
    expect(heard.size).toBeGreaterThan(30);
  });
});
