import { describe, expect, it } from 'vitest';
import { steadyTrack } from '../core/fake-tracks.ts';
import type { Track } from '../core/ports.ts';

import { Queue } from './queue.ts';

const song = (id: string, bpm = 120): Track => ({ id, title: id, profile: steadyTrack(bpm) });
const [a, b, c] = [song('a'), song('b'), song('c')];

function queueOf(tracks: Track[], { inOrder = true, random = () => 0 } = {}) {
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
