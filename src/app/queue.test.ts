import { describe, expect, it } from 'vitest';
import { steadyTrack } from '../core/fake-tracks.ts';
import type { Track } from '../core/ports.ts';
import { Queue } from './queue.ts';

const song = (id: string, bpm = 120): Track => ({ id, title: id, analysis: steadyTrack(bpm) });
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
    queue.markFailed(a);
    expect(take(2)).toEqual(['b', 'b']);
    queue.tap(a);
    expect(take(1)).toEqual(['a']);
  });

  it('has nothing to offer from an empty or a broken crate', () => {
    expect(queueOf([]).take(1)).toEqual([undefined]);
    const { queue, take } = queueOf([a]);
    queue.markFailed(a);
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
    queue.setMixOrder(true, song('150', 150));
    expect(take(1)).toEqual(['156']);
  });

  it('does not play the live track again at once in a crate that holds it', () => {
    const queue = new Queue();
    queue.open({ tracks: [a, b], keepOrder: true }, a);
    expect(queue.take()?.track.id).toBe('b');
  });
});
