import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakePack } from '../core/jam/fake-pack.ts';
import { FakeLoopSource } from '../core/jam/fake-loop-source.ts';
import { FakePlayer } from '../core/jam/fake-player.ts';
import { isDrum, type PadLayer, type SoundId } from '../core/jam/loops.ts';
import { MOST_DECODED_BYTES } from '../core/jam/ports.ts';
import { SoundNotStarted, SourceUnreachable } from '../core/ports.ts';
import { Shelf } from './shelf.ts';

const pack = fakePack();
const all = [...pack.loops.keys(), ...pack.effects.keys()];
/** Loops of 8 bars in stereo have 5.4 MB each in the fast room, so 21 of them fit. */
const stereo = [...pack.loops.values()]
  .filter(({ room, channels, layer }) => room === 'fast' && channels === 2 && !isDrum(layer))
  .map(({ id }) => id);
const rock = (layer: PadLayer) =>
  [...pack.loops.values()].find((loop) => loop.style === 'rock' && loop.layer === layer)!.id;

const settle = async () => {
  for (let turn = 0; turn < 60; turn++) await null;
};

let player: FakePlayer;
let source: FakeLoopSource;
let shelf: Shelf;
beforeEach(() => {
  player = new FakePlayer();
  source = new FakeLoopSource(pack);
  shelf = new Shelf(player, source);
  shelf.open(pack);
});

const tend = async (
  keeps: readonly SoundId[],
  wants: readonly SoundId[] = [],
  played: readonly SoundId[] = [],
) => {
  shelf.tend({ keeps, wants, played });
  await settle();
};
const wait = async (seconds: number) => {
  player.timeS += seconds;
  shelf.work();
  await settle();
};

describe('files', () => {
  it('come in the order in which they are needed, three at a time', async () => {
    source.isSlow = true;
    await tend(stereo.slice(0, 5));
    expect(source.reads).toEqual(stereo.slice(0, 3));
    source.deliver(stereo[1]);
    await settle();
    expect(source.reads).toEqual(stereo.slice(0, 4));
    expect(shelf.holds(stereo[1]!)).toBe(true);
    expect(shelf.holds(stereo[0]!)).toBe(false);
    expect(source.mostAtOnce).toBe(3);
  });

  it('that are needed first after a tap wait only for those on their way', async () => {
    source.isSlow = true;
    await tend(stereo.slice(0, 9));
    await tend([...stereo.slice(20, 22), ...stereo.slice(0, 9)]);
    source.deliver(stereo[0]);
    source.deliver(stereo[1]);
    await settle();
    expect(source.reads).toEqual([...stereo.slice(0, 3), ...stereo.slice(20, 22)]);
  });

  it('are fetched once, and stay for later', async () => {
    await tend(stereo.slice(0, 5));
    await tend(stereo.slice(5, 7));
    await tend(stereo.slice(0, 5));
    expect(source.reads).toEqual(stereo.slice(0, 7));
  });

  it('never take more than 48 MB: those nobody needs any more go first, the oldest before the others', async () => {
    source.fileBytes = 1_000_000;
    await tend(all.slice(0, 40));
    expect(shelf.fileBytes).toBe(40e6);
    await tend(all.slice(35, 60));
    expect(shelf.fileBytes).toBe(48e6);
    expect(all.slice(35, 60).every((id) => shelf.holds(id))).toBe(true);
    expect(all.slice(0, 40).filter((id) => shelf.holds(id))).toEqual(all.slice(12, 40));
  });

  it('are not fetched when there is no room for all, and nothing is fetched over and over', async () => {
    source.fileBytes = 1_000_000;
    await tend(all.slice(0, 100));
    for (let second = 0; second < 20; second++) await wait(1);
    expect(shelf.fileBytes).toBeLessThanOrEqual(48e6);
    expect(all.slice(0, 48).every((id) => shelf.holds(id))).toBe(true);
    expect(source.reads.length).toBeLessThan(55);
  });
});

describe('decoded loops', () => {
  it('are ready once they can sound, the most urgent first', async () => {
    await tend(stereo.slice(0, 5), stereo.slice(0, 2));
    expect([...shelf.ready]).toEqual(stereo.slice(0, 2));
    expect(player.ready).toEqual(shelf.ready);
  });

  it('are decoded from a copy, so that they can come back', async () => {
    await tend(stereo.slice(0, 1), stereo.slice(0, 1));
    shelf.clear();
    expect(shelf.ready.size).toBe(0);
    expect(shelf.isEmpty).toBe(true);
    await tend(stereo.slice(0, 1), stereo.slice(0, 1));
    expect(shelf.ready.size).toBe(1);
    expect(source.reads).toHaveLength(1);
  });

  it('never take more than one song of five minutes, and stay as long as there is room', async () => {
    await tend(stereo.slice(0, 40), stereo.slice(0, 21));
    expect(shelf.ready.size).toBe(21);
    await tend(stereo.slice(0, 40), stereo.slice(20, 25));
    expect([...shelf.ready].toSorted()).toEqual(stereo.slice(4, 25).toSorted());
    expect(player.peakBytes).toBeLessThanOrEqual(MOST_DECODED_BYTES);
  });

  it('that sound are never dropped, whatever is wanted', async () => {
    const played = stereo.slice(0, 4);
    await tend(stereo, stereo.slice(0, 21), played);
    await tend(stereo, stereo.slice(30, 60), played);
    expect(played.every((id) => shelf.ready.has(id))).toBe(true);
    expect([...shelf.ready].filter((id) => stereo.indexOf(id) >= 30)).toEqual(stereo.slice(30, 47));
  });

  it('may ring for a moment after their last beat', async () => {
    const [voice] = stereo;
    await tend(stereo, stereo.slice(0, 21), [voice!]);
    await tend(stereo, stereo.slice(30, 60));
    expect(shelf.ready.has(voice!)).toBe(true);
    await wait(5);
    await tend(stereo, stereo.slice(30, 60));
    expect(shelf.ready.has(voice!)).toBe(false);
  });

  it('come only when there is room for them beside the songs', async () => {
    shelf.mayDecode = false;
    await tend(stereo.slice(0, 5), stereo.slice(0, 5));
    expect(player.report.bytes).toBe(0);
    shelf.mayDecode = true;
    await wait(0.1);
    expect(shelf.ready.size).toBe(5);
  });

  it('that are still being decoded when the DJ goes are freed right after', async () => {
    let decoded = () => {};
    const load = player.load.bind(player);
    vi.spyOn(player, 'load').mockImplementation(async (sound, file) => {
      await load(sound, file);
      await new Promise<void>((done) => (decoded = done));
    });
    await tend(stereo.slice(0, 1), stereo.slice(0, 1));
    shelf.clear();
    expect(shelf.isEmpty).toBe(false);
    decoded();
    await settle();
    expect(shelf.isEmpty).toBe(true);
    expect(player.report.bytes).toBe(0);
  });
});

describe('what is at hand', () => {
  it('is all of the pack while the Mac answers', () => {
    expect([...shelf.atHand].toSorted()).toEqual(all.toSorted());
  });

  it('is only what the phone holds while the Mac is away, and all of it again once it answers', async () => {
    await tend(stereo.slice(0, 5));
    source.isAwake = false;
    await tend(stereo.slice(0, 9));
    expect(shelf.isAway).toBe(true);
    expect([...shelf.atHand]).toEqual(stereo.slice(0, 5));
    const asked = source.reads.length;
    await wait(4.9);
    expect(source.reads).toHaveLength(asked);
    // One question is enough to find out.
    await wait(0.2);
    expect(source.reads).toHaveLength(asked + 1);
    source.isAwake = true;
    await wait(5);
    expect(shelf.isAway).toBe(false);
    expect(shelf.atHand.size).toBe(all.length);
    expect(stereo.slice(0, 9).every((id) => shelf.holds(id))).toBe(true);
  });

  it('comes back also when nothing was missing', async () => {
    await tend(stereo.slice(0, 5));
    shelf.lose();
    expect(shelf.atHand.size).toBe(5);
    await wait(5);
    expect(shelf.isAway).toBe(false);
  });

  it('does not wait for files that hang since the Mac went to sleep', async () => {
    source.isSlow = true;
    await tend(stereo.slice(0, 5));
    shelf.lose();
    // Whoever watches the Mac says so again and again.
    await wait(3);
    shelf.lose();
    source.isSlow = false;
    await wait(2);
    expect(shelf.isAway).toBe(false);
    expect(stereo.slice(0, 5).every((id) => shelf.holds(id))).toBe(true);
    source.isAwake = false;
    source.deliver();
    await settle();
    expect(shelf.isAway).toBe(false);
  });

  it('comes back at once when somebody else hears from the Mac', async () => {
    source.isAwake = false;
    await tend(stereo.slice(0, 5));
    source.isAwake = true;
    shelf.find();
    await settle();
    expect(shelf.holds(stereo[4]!)).toBe(true);
  });

  it('is the same set until something changes', async () => {
    const { atHand, ready } = shelf;
    await wait(1);
    expect(shelf.atHand).toBe(atHand);
    expect(shelf.ready).toBe(ready);
    await tend(stereo.slice(0, 1), stereo.slice(0, 1));
    expect(shelf.ready).not.toBe(ready);
    // It could be had before as well.
    expect(shelf.atHand).toBe(atHand);
  });

  it('has no file that is gone or broken, and nobody asks for that again', async () => {
    source.missing.add(stereo[0]!);
    vi.spyOn(player, 'load').mockRejectedValueOnce(new Error('This loop will not play'));
    await tend(stereo.slice(0, 2), stereo.slice(0, 2));
    await wait(20);
    expect(source.reads).toEqual(stereo.slice(0, 2));
    expect(shelf.isAway).toBe(false);
    expect(shelf.atHand.size).toBe(all.length - 2);
    expect(shelf.brokenCount).toBe(2);
    shelf.forgive();
    await wait(1);
    expect(shelf.ready).toEqual(new Set([stereo[1]]));
  });
});

describe('another pack on the Mac, while the first one is still in use', () => {
  const [held, gone, kept] = [stereo.slice(0, 3), stereo.slice(3, 6), stereo.slice(6, 8)];
  const isOld = (id: SoundId) => held.includes(id) || gone.includes(id);
  const other = { ...pack, loops: new Map([...pack.loops].filter(([id]) => !isOld(id))) };

  it('leaves what is in both and what is held, and nobody asks for the rest', async () => {
    await tend(held);
    shelf.offer(other);
    const left = all.filter((id) => !gone.includes(id));
    expect([...shelf.atHand].toSorted()).toEqual(left.toSorted());
    await tend([...held, ...gone, ...kept]);
    expect(source.reads).toEqual([...held, ...kept]);
    expect(shelf.brokenCount).toBe(0);
    shelf.offer(null);
    expect([...shelf.atHand].toSorted()).toEqual([...held, ...kept].toSorted());
    // Or the first one is back.
    shelf.offer(pack);
    expect(shelf.atHand.size).toBe(all.length);
  });

  it('cannot bring back a file that had to make room', async () => {
    source.fileBytes = 1_000_000;
    await tend(held);
    shelf.offer(other);
    expect(shelf.atHand.has(held[0]!)).toBe(true);
    await tend(all.filter((id) => !isOld(id)).slice(0, 46));
    expect(held.map((id) => shelf.atHand.has(id))).toEqual([false, true, true]);
  });

  it('counts only until that pack is opened', async () => {
    shelf.offer(other);
    shelf.open(other);
    expect(shelf.atHand.size).toBe(all.length - 6);
    shelf.open(pack);
    expect(shelf.atHand.size).toBe(all.length);
  });
});

describe('a player that cannot start', () => {
  it('is no fault of the loop, and is asked again only after another tap', async () => {
    const load = vi.spyOn(player, 'load').mockRejectedValueOnce(new SoundNotStarted());
    await tend([rock('band')], [rock('band')]);
    expect(shelf.hasNoSound).toBe(true);
    expect(shelf.atHand.has(rock('band'))).toBe(true);
    await wait(60);
    expect(load).toHaveBeenCalledTimes(1);
    shelf.forgive();
    await settle();
    expect(shelf.hasNoSound).toBe(false);
    expect(shelf.ready.size).toBe(1);
  });

  it('because the Mac went away is asked again after 5 seconds', async () => {
    const load = vi.spyOn(player, 'load').mockRejectedValueOnce(new SourceUnreachable());
    await tend([rock('band')], [rock('band')]);
    expect(shelf.isAway).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);
    await wait(5);
    expect(shelf.ready.size).toBe(1);
    expect(shelf.isAway).toBe(false);
  });
});
