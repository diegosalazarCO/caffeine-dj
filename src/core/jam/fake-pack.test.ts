import { describe, expect, it } from 'vitest';
import { fakePack, fakePackFile, loopCountsOf } from './fake-pack.ts';
import {
  homesIn,
  isDrum,
  isOneHome,
  PAD_LAYERS,
  ROOM_IDS,
  ROOMS,
  STYLES,
  type Home,
  type Loop,
  type PadLayer,
  type RoomId,
} from './loops.ts';

// The two that other tests play with, and one more, as nothing here may depend on a seed.
const SEEDS = [1, 2, 3];

describe.each(SEEDS)('the made-up pack %i', (seed) => {
  const pack = fakePack(seed);
  const { loops, effects, styles } = pack;
  const homes = homesIn(pack);
  const all = [...loops.values()];
  const those = (home: Home, layer: PadLayer) =>
    all.filter((loop) => isOneHome(loop, home) && loop.layer === layer);
  const bedsIn = (room: RoomId) =>
    all.flatMap((loop) => (loop.layer === 'band' && loop.room === room ? [loop.bed!] : []));

  it('has all the loops that are planned for the real one', () => {
    expect(styles).toEqual(STYLES);
    for (const home of homes) {
      const counts = loopCountsOf(home);
      for (const layer of PAD_LAYERS)
        expect(those(home, layer), `${home.style} ${home.room} ${layer}`).toHaveLength(
          counts[layer],
        );
    }
    expect(loopCountsOf({ style: 'rock', room: 'fast' })).toEqual({
      ...{ kick: 10, snare: 9, hats: 9, perc: 8, bass: 14, band: 14, riff: 10, voice: 16 },
    });
    expect(loopCountsOf({ style: 'house', room: 'house' })).toEqual({
      ...{ kick: 20, snare: 19, hats: 19, perc: 14, bass: 26, band: 26, riff: 18, voice: 24 },
    });
    expect(ROOM_IDS.map((room) => bedsIn(room).length)).toEqual([84, 28, 60, 90, 24]);
  });

  it('has metal and rave in several tempos, some of them with hardly enough', () => {
    expect(homes).toHaveLength(STYLES.length + 5);
    const songsOf = (home: Home) => new Set(those(home, 'band').map(({ songId }) => songId)).size;
    const metal = homes.filter(({ style }) => style === 'metal');
    expect(metal.map(({ room }) => room)).toEqual(['dembow', 'house', 'fast', 'rush']);
    expect(metal.map(songsOf)).toEqual([4, 4, 9, 5]);
  });

  it('has 2 rises and 2 hits for each room', () => {
    const names = [...effects.values()].map(({ room, kind, beats }) => `${room} ${kind} ${beats}`);
    expect(names).toEqual(
      ROOM_IDS.flatMap((room) => ['rise 8', 'rise 8', 'hit 4', 'hit 4'].map((e) => `${room} ${e}`)),
    );
  });

  it('has voices and riffs that fit 25 to 60 % of the beds of their room, and always their own', () => {
    for (const { layer, room, over, bed } of all) {
      if (layer !== 'voice' && layer !== 'riff') continue;
      const beds = bedsIn(room);
      expect(over.length / beds.length).toBeGreaterThanOrEqual(0.25);
      expect(over.length / beds.length).toBeLessThanOrEqual(0.6);
      expect(new Set(over).size).toBe(over.length);
      expect(over.every((id) => beds.includes(id))).toBe(true);
      if (bed) expect(over).toContain(bed);
    }
  });

  it('gives about half of the voices the band that they sang with, and no riff', () => {
    const voices = all.filter(({ layer }) => layer === 'voice');
    const share = voices.filter(({ bed }) => bed).length / voices.length;
    expect(share).toBeGreaterThan(0.35);
    expect(share).toBeLessThan(0.75);
    expect(all.some(({ layer, bed }) => layer === 'riff' && bed)).toBe(false);
  });

  it('cuts each loop from bars of its own, and only a voice out of a bed', () => {
    const placeOf = ({ songId, bar }: Loop) => `${songId} ${bar}`;
    const cut = all.filter(
      ({ layer, bed }) =>
        layer === 'kick' || !(isDrum(layer) || layer === 'bass' || (layer === 'voice' && bed)),
    );
    expect(new Set(cut.map(placeOf)).size).toBe(cut.length);
    const voices = all.filter(({ layer }) => layer === 'voice');
    expect(new Set(voices.map(placeOf)).size).toBe(voices.length);
  });

  it('cuts kick, snare and hats from the same bars, and one of each home lacks a snare or hats', () => {
    for (const home of homes) {
      const [kicks, snares, hats, percs] = (['kick', 'snare', 'hats', 'perc'] as const).map(
        (layer) => those(home, layer).map(({ songId, bar }) => `${songId} ${bar}`),
      );
      expect(kicks!.filter((bars) => !snares!.includes(bars))).toHaveLength(1);
      expect(kicks!.filter((bars) => !hats!.includes(bars))).toHaveLength(1);
      expect(snares!.every((bars) => kicks!.includes(bars))).toBe(true);
      expect(percs!.some((bars) => kicks!.includes(bars))).toBe(false);
    }
  });

  it('takes few loops of a layer from one song', () => {
    const most = { kick: 2, snare: 2, hats: 2, perc: 1, bass: 2, band: 2, riff: 1, voice: 2 };
    for (const [layer, limit] of Object.entries(most)) {
      const counts = new Map<string, number>();
      for (const loop of all)
        if (loop.layer === layer) counts.set(loop.songId, (counts.get(loop.songId) ?? 0) + 1);
      expect(Math.max(...counts.values()), layer).toBeLessThanOrEqual(limit);
    }
  });

  it('has a title of its own for every song', () => {
    const titles = new Map(all.map(({ songId, song }) => [songId, song]));
    expect(new Set(titles.values()).size).toBe(titles.size);
    expect(titles.size).toBeGreaterThan(210);
    expect(titles.size).toBeLessThanOrEqual(260);
  });

  it('has a pickup and an ending of up to two beats around every voice', () => {
    for (const { layer, room, lead, tail } of all) {
      const most = 4_800 + (layer === 'voice' ? 2 * ROOMS[room].beatFrames : 0);
      for (const frames of [lead, tail]) {
        expect(frames).toBeGreaterThanOrEqual(4_800);
        expect(frames).toBeLessThanOrEqual(most);
        expect(Number.isInteger(frames)).toBe(true);
      }
    }
  });
});

it('is the same pack for the same seed, and another one for another', () => {
  expect(fakePackFile(3)).toEqual(fakePackFile(3));
  const ids = new Set(fakePackFile(3).loops.map(({ id }) => id));
  expect(fakePackFile(4).loops.some(({ id }) => ids.has(id))).toBe(false);
});
