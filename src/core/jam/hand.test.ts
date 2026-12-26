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
import { bytesOf, homesIn, isOneHome, parsePack, ROOM_IDS, STYLE, type Home } from './loops.ts';
import { misfits } from './measures.ts';
import type { Hand, Variation } from './state.ts';

const pack = fakePack();
const everything = new Set(pack.loops.keys());
const loopOf = (id: string) => pack.loops.get(id)!;
const dealOf = ({ style, room }: Home, change: Partial<Deal> = {}): Deal => ({
  ...{ pack, style, room, atHand: everything, nights: [], past: [], seen: [] },
  ...change,
});

/** So many variations of one genre in one tempo, one after the other. */
function deals({ style, room }: Home, count: number, seed = 1): readonly Hand[] {
  const past: Variation[] = [];
  for (let i = 0; i < count; i++) {
    const hand = dealHand(dealOf({ style, room }, { past }), diceOf(seed, i))!;
    past.push({ style, room, hand });
  }
  return past.map(({ hand }) => hand);
}
const songsWithBeds = (home: Home) =>
  new Set(
    [...pack.loops.values()].flatMap((loop) =>
      isOneHome(loop, home) && loop.layer === 'band' ? [loop.songId] : [],
    ),
  ).size;

describe.each(homesIn(pack))('a variation of $style in $room', ({ style, room }) => {
  const home = { style, room };
  const hands = [1, 2, 3, 4].flatMap((seed) => deals(home, 40, seed));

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
        (loop) =>
          loop.layer === 'hats' && isOneHome(loop, home) && loop.songId === songOf(pack, kick[0]!),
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

  it('has only loops of its own tempo, and voices and riffs of its own genre or a near one', () => {
    for (const hand of hands) {
      expect(misfits(pack, { hand, ...home })).toEqual([]);
      for (const id of soundsOf(pack, hand)) expect(loopOf(id).room).toBe(room);
      for (const id of [...hand.riff, ...hand.voice])
        expect([style, ...STYLE[style].near]).toContain(loopOf(id).style);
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

  it('sings over a bed first what was sung over these bars in the song', () => {
    for (const { voice, beds } of hands) {
      const own = voice.map(loopOf).find(({ bed }) => bed === beds[0]);
      if (own) expect(voice[0]).toBe(own.id);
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
    if (hostsOf(pack, home).length === 1) expect(share).toBe(0);
    // Where only a near style has a loop that fits, it comes more often than it was drawn.
    else expect(share).toBeLessThan(0.4);
  });

  it('has each song as its base once before any is again', () => {
    const songs = songsWithBeds(home);
    const bases = deals(home, 2 * songs).map((hand) => baseOf(pack, hand));
    expect(new Set(bases.slice(0, songs)).size).toBe(songs);
    expect(new Set(bases.slice(songs)).size).toBe(songs);
    for (const [i, base] of bases.slice(1).entries()) expect(base).not.toBe(bases[i]);
  });
});

it('leaves room in 110 MB for two variations and the effects of both of their rooms', () => {
  const sizes = homesIn(pack).flatMap((home) =>
    deals(home, 60).map((hand) =>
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
  const [HOUSE, ROCK] = [
    { style: 'house', room: 'house' },
    { style: 'rock', room: 'fast' },
  ] as const;
  const without = (isGone: (id: string) => boolean) =>
    new Set([...everything].filter((id) => !isGone(id)));

  it('leaves variations of what is at hand', () => {
    const kept = [...loops.values()].filter(({ songId }, i) => i % 3 === 0 || songId < 'M');
    const atHand = new Set(kept.map(({ id }) => id));
    for (let i = 0; i < 20; i++) {
      const hand = dealHand(dealOf(HOUSE, { atHand }), diceOf(i))!;
      for (const id of soundsOf(pack, hand)) expect(atHand).toContain(id);
    }
  });

  it('has none without any kick, any hats or any bed', () => {
    for (const layer of ['kick', 'hats', 'bass'] as const) {
      const atHand = without((id) => loopOf(id).layer === layer);
      expect(dealHand(dealOf(ROCK, { atHand }), diceOf(1))).toBeNull();
    }
    for (const layer of ['snare', 'perc', 'riff', 'voice'] as const) {
      const atHand = without((id) => loopOf(id).layer === layer);
      const hand = dealHand(dealOf(ROCK, { atHand }), diceOf(1))!;
      expect(hand[layer]).toEqual([]);
      expect(openingOf(pack, hand).every((id) => atHand.has(id))).toBe(true);
    }
  });
});

it('begins with the bars that its own singer fits over, about three times as often', () => {
  const voices = [...pack.loops.values()].filter(({ layer }) => layer === 'voice');
  const hands = homesIn(pack).flatMap((home) =>
    [1, 2, 3, 4].flatMap((seed) => deals(home, 40, seed)),
  );
  const isSung = (hand: Hand, bed: string) =>
    voices.some(({ id, songId }) => songId === baseOf(pack, hand) && fitsOver(pack, id, bed));
  // Only one of the two beds has a voice of its own.
  const open = hands.filter(({ beds: [a, b], ...hand }) => {
    const whole = { ...hand, beds: [a, b] as const };
    return isSung(whole, a) !== isSung(whole, b);
  });
  const first = open.filter((hand) => isSung(hand, hand.beds[0])).length;
  expect(open.length).toBeGreaterThan(20);
  expect(first / open.length).toBeGreaterThan(0.6);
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
