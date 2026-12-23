import { describe, expect, it } from 'vitest';
import { steadyTrack } from '../core/fake-tracks.ts';
import type { Track } from '../core/ports.ts';
import { Queue } from './queue.ts';

const song = (id: string, bpm = 120): Track => ({ id, title: id, profile: steadyTrack(bpm) });
const [a, b, c] = [song('a'), song('b'), song('c')];

function queueOf(tracks: Track[], keepOrder = true) {
  const queue = new Queue();
  queue.open({ tracks, keepOrder });
  const take = (count: number) => Array.from({ length: count }, () => queue.take()?.track.id);
  return { queue, take };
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

describe('the order of a crate', () => {
  const crate = [song('100', 100), song('150', 150), song('104', 104), song('156', 156)];
  const ids = ({ tracks }: Queue) => tracks.map(({ id }) => id);

  it('puts neighbours that mix well together, unless somebody chose the order', () => {
    expect(ids(queueOf(crate, false).queue)).toEqual(['100', '104', '150', '156']);
    expect(ids(queueOf(crate, true).queue)).toEqual(['100', '150', '104', '156']);
  });

  it('is one tap away, and back, without repeating what was played', () => {
    const { queue, take } = queueOf(crate, false);
    expect(take(2)).toEqual(['100', '104']);
    queue.setMixOrder(false);
    expect(ids(queue)).toEqual(['100', '150', '104', '156']);
    expect(take(1)).toEqual(['150']);
    queue.setMixOrder(true);
    expect(take(1)).toEqual(['156']);
  });

  it('does not play the live track again at once in a crate that holds it', () => {
    const queue = new Queue();
    queue.open({ tracks: [a, b], keepOrder: true }, a);
    expect(queue.take()?.track.id).toBe('b');
  });

  it('goes on where it was when a crate is opened again', () => {
    const { queue, take } = queueOf([a, b, c]);
    take(2);
    queue.open({ tracks: [song('x')], keepOrder: true });
    take(1);
    queue.open({ tracks: [a, b, c], keepOrder: true });
    expect(take(2)).toEqual(['c', 'a']);
  });

  it('puts what the analyser found to use in the next round', () => {
    const unknown = crate.map(({ id }) => ({ id, title: id }));
    const { queue, take } = queueOf(unknown, false);
    expect(take(4)).toEqual(['100', '150', '104', '156']);
    for (const { id, profile } of crate) queue.learn(id, profile!);
    // Closest to 156, which was the last to play, and from there on.
    expect(take(4)).toEqual(['150', '100', '104', '156']);
  });
});

describe('a crate that grows while it is open', () => {
  const [at100, at150, at104, at156] = [100, 150, 104, 156].map((bpm) => song(`${bpm}`, bpm));
  const at102 = song('102', 102);
  const ids = ({ tracks }: Queue) => tracks.map(({ id }) => id);

  it('keeps the list still until a song is taken, and then finds a place for what is new', () => {
    const { queue, take } = queueOf([at100!, at150!, at104!, at156!], false);
    take(1);
    queue.update([at102, at100!, at150!, at104!, at156!]);
    expect(ids(queue)).toEqual(['100', '104', '150', '156', '102']);
    expect(take(1)).toEqual(['102']);
    expect(ids(queue)).toEqual(['100', '102', '104', '150', '156']);
  });

  it('puts songs in order once they have been analysed, but not the one that is first on the list', () => {
    const crate = [at100!, at150!, at104!, at156!];
    const { queue, take } = queueOf(
      crate.map(({ id, title }) => ({ id, title })),
      false,
    );
    queue.update(crate.toReversed());
    expect(ids(queue)).toEqual(['100', '150', '104', '156']);
    expect(take(4)).toEqual(['100', '104', '156', '150']);
  });

  it('knows what fits a song that was analysed only while it played', () => {
    const crate = [at100!, at150!, at104!];
    const { queue, take } = queueOf(
      crate.map(({ id, title }) => ({ id, title })),
      false,
    );
    take(1);
    queue.update(crate);
    expect(take(1)).toEqual(['104']);
  });

  it('forgets songs that are gone, and keeps the order somebody chose', () => {
    const { queue, take } = queueOf([a, b, c]);
    take(1);
    queue.update([c, a]);
    expect(ids(queue)).toEqual(['c', 'a']);
    expect(take(1)).toEqual(['c']);
    const mixed = queueOf([at100!, at104!, at150!], false).queue;
    mixed.update([at150!, at100!]);
    expect(ids(mixed)).toEqual(['100', '150']);
  });
});

describe('the walk through a crate', () => {
  const crate = [150, 100, 104, 156].map((bpm) => song(`${bpm}`, bpm));

  it('goes on from a tapped track to one that mixes with it', () => {
    const { queue, take } = queueOf(crate, false);
    take(1);
    queue.tap(crate[2]!);
    expect(take(3)).toEqual(['104', '100', '156']);
  });

  it('goes on after a broken track as if that had never been there', () => {
    const { queue, take } = queueOf(crate, false);
    take(1);
    queue.tap(song('broken', 102));
    queue.markFailed(queue.take()!);
    expect(take(1)).toEqual(['156']);
  });
});

describe('no track follows itself', () => {
  it('when it is tapped just before the crate starts again', () => {
    const { queue, take } = queueOf([a, b, c]);
    take(3);
    queue.tap(a);
    expect(take(5)).toEqual(['a', 'b', 'c', 'a', 'b']);
  });

  it('when the crate is opened again after it was taken', () => {
    const { queue, take } = queueOf([a, b, c]);
    take(2);
    // Track a still plays, and b is on its way.
    queue.open({ tracks: [a, b, c], keepOrder: true }, a);
    expect(take(1)).toEqual(['c']);
  });

  it('when the order changes at the start of a round', () => {
    const { queue, take } = queueOf([a, b, c]);
    const change = (on: boolean) => {
      queue.putBack(queue.take()!);
      queue.setMixOrder(on);
    };
    take(3);
    change(true);
    expect(take(1)).toEqual(['a']);
    take(2);
    // The latest is c again, or the first of the crate after one more round.
    queue.tap(a);
    take(1);
    change(false);
    expect(take(2)).toEqual(['b', 'c']);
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
