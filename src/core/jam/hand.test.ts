import { describe, expect, it } from 'vitest';
import { fakePack, fakePackFile } from './fake-pack.ts';
import {
  baseOf,
  bedOf,
  dealHand,
  fitsOver,
  hostsOf,
  openingOf,
  songOf,
  songsIn,
  soundsOf,
  type Deal,
} from './hand.ts';
import { diceOf } from './journey.ts';
import { bytesOf, parsePack, ROOM_IDS, STYLE, STYLES, type StyleId } from './loops.ts';
import { misfits } from './measures.ts';
import type { Hand, Variation } from './state.ts';

const pack = fakePack();
const everything = new Set(pack.loops.keys());
const loopOf = (id: string) => pack.loops.get(id)!;
const dealOf = (style: StyleId, change: Partial<Deal> = {}): Deal => ({
  ...{ pack, style, atHand: everything, nights: [], past: [], seen: [] },
  ...change,
});

/** So many variations of one style, one after the other. */
function deals(style: StyleId, count: number, seed = 1): readonly Hand[] {
  const past: Variation[] = [];
  for (let i = 0; i < count; i++)
    past.push({ style, hand: dealHand(dealOf(style, { past }), diceOf(seed, i))! });
  return past.map(({ hand }) => hand);
}
const songsWithBeds = (style: StyleId) =>
  new Set(
    [...pack.loops.values()].flatMap((loop) =>
      loop.style === style && loop.layer === 'band' ? [loop.songId] : [],
    ),
  ).size;

describe.each(STYLES)('a variation of %s', (style) => {
  const hands = [1, 2, 3, 4].flatMap((seed) => deals(style, 40, seed));

  it('has 2 to 4 songs, and 4 only with a guest', () => {
    for (const hand of hands) {
      const songs = songsIn(pack, hand);
      expect(songs.length).toBeGreaterThanOrEqual(2);
      expect(songs.length).toBeLessThanOrEqual(4);
      const beat = [...hand.kick, ...hand.snare, ...hand.hats, ...hand.perc].map((id) =>
        songOf(pack, id),
      );
      const isGuest = (id: string) => ![baseOf(pack, hand), ...beat].includes(songOf(pack, id));
      const guests = new Set([...hand.riff, ...hand.voice].filter(isGuest));
      expect(guests.size).toBeLessThanOrEqual(1);
      if (songs.length === 4) expect(guests.size).toBe(1);
    }
  });

  it('has its chords and its bass from one song, and its drums from one cut', () => {
    for (const { beds, kick, snare, hats } of hands) {
      const parts = beds.flatMap((bed) => Object.values(bedOf(pack, bed)));
      expect(new Set(parts.map((id) => songOf(pack, id))).size).toBe(1);
      const cuts = [...kick, ...snare].map(loopOf).map(({ songId, bar }) => `${songId} ${bar}`);
      expect(new Set(cuts).size).toBe(1);
      // One beat of each style has no hats that are worth keeping.
      const hasHats = [...pack.loops.values()].some(
        ({ layer, songId }) => layer === 'hats' && songId === songOf(pack, kick[0]!),
      );
      if (hasHats) expect(songOf(pack, hats[0]!)).toBe(songOf(pack, kick[0]!));
    }
  });

  it('has the percussion of another song than its drums, and the second hats go with it', () => {
    for (const { kick, perc, hats } of hands) {
      expect(perc).toHaveLength(1);
      expect(songOf(pack, perc[0]!)).not.toBe(songOf(pack, kick[0]!));
      if (hats[1]) expect(songOf(pack, hats[1])).toBe(songOf(pack, perc[0]!));
    }
  });

  it('has only voices and riffs that fit, of its own style or a near one of its tempo', () => {
    for (const hand of hands) {
      expect(misfits(pack, { hand, style })).toEqual([]);
      for (const id of [...hand.riff, ...hand.voice]) {
        const { style: from, room } = loopOf(id);
        expect(room).toBe(STYLE[style].room);
        expect([style, ...STYLE[style].near]).toContain(from);
      }
    }
  });

  it('has the voice of its own song where that fits', () => {
    for (const hand of hands) {
      const base = baseOf(pack, hand);
      const own = [...pack.loops.values()].filter(
        ({ id, layer, songId }) =>
          layer === 'voice' && songId === base && fitsOver(pack, id, hand.beds[0]),
      );
      if (own.length) expect(songOf(pack, hand.voice[0]!)).toBe(base);
    }
  });

  it('has voices of one song only, the one that the card names', () => {
    for (const { voice } of hands)
      expect(new Set(voice.map((id) => songOf(pack, id))).size).toBeLessThanOrEqual(1);
  });

  it('has a guest of a near style in about one of five variations with a guest', () => {
    const guests = hands.flatMap((hand) => {
      const base = baseOf(pack, hand);
      const [guest] = [...hand.voice, ...hand.riff].filter((id) => songOf(pack, id) !== base);
      return guest ? [loopOf(guest).style !== style] : [];
    });
    const share = guests.filter(Boolean).length / guests.length;
    if (hostsOf(style).length === 1) expect(share).toBe(0);
    // Where only a near style has a loop that fits, it comes more often than it was drawn.
    else expect(share).toBeLessThan(0.4);
  });

  it('has each song as its base once before any is again', () => {
    const songs = songsWithBeds(style);
    const bases = deals(style, 2 * songs).map((hand) => baseOf(pack, hand));
    expect(new Set(bases.slice(0, songs)).size).toBe(songs);
    expect(new Set(bases.slice(songs)).size).toBe(songs);
    for (const [i, base] of bases.slice(1).entries()) expect(base).not.toBe(bases[i]);
  });
});

it('leaves room in 110 MB for two variations and the effects of both of their rooms', () => {
  const sizes = STYLES.flatMap((style) =>
    deals(style, 60).map((hand) =>
      soundsOf(pack, hand).reduce((sum, id) => sum + bytesOf(loopOf(id)), 0),
    ),
  );
  const effects = ROOM_IDS.map((room) =>
    [...pack.effects.values()].reduce(
      (sum, effect) => sum + (effect.room === room ? bytesOf(effect) : 0),
      0,
    ),
  ).toSorted((a, b) => b - a);
  const [first, second] = sizes.toSorted((a, b) => b - a);
  expect(first! + second! + effects[0]! + effects[1]!).toBeLessThanOrEqual(110_000_000);
});

describe('a Mac that is away', () => {
  const { loops } = pack;
  const without = (isGone: (id: string) => boolean) =>
    new Set([...everything].filter((id) => !isGone(id)));

  it('leaves variations of what is at hand', () => {
    const kept = [...loops.values()].filter(({ songId }, i) => i % 3 === 0 || songId < 'M');
    const atHand = new Set(kept.map(({ id }) => id));
    for (let i = 0; i < 20; i++) {
      const hand = dealHand(dealOf('house', { atHand }), diceOf(i))!;
      for (const id of soundsOf(pack, hand)) expect(atHand).toContain(id);
    }
  });

  it('has none without any kick, any hats or any bed', () => {
    for (const layer of ['kick', 'hats', 'bass'] as const) {
      const atHand = without((id) => loopOf(id).layer === layer);
      expect(dealHand(dealOf('rock', { atHand }), diceOf(1))).toBeNull();
    }
    for (const layer of ['snare', 'perc', 'riff', 'voice'] as const) {
      const atHand = without((id) => loopOf(id).layer === layer);
      const hand = dealHand(dealOf('rock', { atHand }), diceOf(1))!;
      expect(hand[layer]).toEqual([]);
      expect(openingOf(pack, hand).every((id) => atHand.has(id))).toBe(true);
    }
  });
});

it('never plays a riff over the very bars of the band that it was cut from', () => {
  const file = fakePackFile();
  const riff = file.loops.find(({ layer }) => layer === 'riff')!;
  const band = file.loops.find(({ layer, bed }) => layer === 'band' && riff.over!.includes(bed!))!;
  const over = (bar: number) => {
    const same = { ...riff, song: band.song, songId: band.songId, bar };
    const loops = file.loops.map((loop) => (loop === riff ? same : loop));
    return fitsOver(parsePack({ ...file, loops })!, riff.id, band.bed!);
  };
  expect(over(band.bar)).toBe(false);
  expect(over(band.bar + 8)).toBe(true);
});
