import { describe, expect, it } from 'vitest';
import { fakePack, fakePackFile, LOOP_COUNTS } from './fake-pack.ts';
import { STYLES, type Loop, type PadLayer, type RoomId, type StyleId } from './loops.ts';

const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

describe.each(SEEDS)('the made-up pack %i', (seed) => {
  const { loops, effects, styles } = fakePack(seed);
  const all = [...loops.values()];
  const those = (style: StyleId, layer: PadLayer) =>
    all.filter((loop) => loop.style === style && loop.layer === layer);
  const bedsIn = (room: RoomId) =>
    all.flatMap((loop) => (loop.layer === 'band' && loop.room === room ? [loop.bed!] : []));

  it('has the 494 loops that are planned for the real one', () => {
    expect(styles).toEqual(STYLES);
    expect(loops.size).toBe(494);
    for (const style of STYLES) {
      const { band } = LOOP_COUNTS[style];
      for (const [layer, count] of Object.entries({ ...LOOP_COUNTS[style], bass: band }))
        expect(those(style, layer as PadLayer), `${style} ${layer}`).toHaveLength(count);
    }
    expect([bedsIn('slow').length, bedsIn('fast').length]).toEqual([28, 70]);
  });

  it('has 2 rises and 2 hits for each room', () => {
    const names = [...effects.values()].map(({ room, kind, beats }) => `${room} ${kind} ${beats}`);
    expect(names).toEqual(
      ['slow', 'fast'].flatMap((room) =>
        ['rise 8', 'rise 8', 'hit 4', 'hit 4'].map((e) => `${room} ${e}`),
      ),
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
    const cut = all.filter(({ layer, bed }) => layer !== 'bass' && !(layer === 'voice' && bed));
    expect(new Set(cut.map(placeOf)).size).toBe(cut.length);
    const voices = all.filter(({ layer }) => layer === 'voice');
    expect(new Set(voices.map(placeOf)).size).toBe(voices.length);
  });

  it('takes few loops of a layer from one song', () => {
    const most = { drums: 2, shakers: 1, bass: 2, band: 2, riff: 1, voice: 2 };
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
    expect(titles.size).toBeGreaterThan(90);
    expect(titles.size).toBeLessThanOrEqual(102);
  });

  it('has a pickup and an ending of up to two beats around every voice', () => {
    for (const { layer, room, lead, tail } of all) {
      const most = layer !== 'voice' ? 4_800 : room === 'fast' ? 46_272 : 60_096;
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
