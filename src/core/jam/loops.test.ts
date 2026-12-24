import { describe, expect, it } from 'vitest';
import { fakePackFile } from './fake-pack.ts';
import {
  BAR_BEATS,
  bytesOf,
  ECHO_S,
  LOOP_BEATS,
  parsePack,
  ROOMS,
  SAMPLE_RATE,
  STYLES,
  type LoopFile,
  type PackFile,
  type PadLayer,
  type Sound,
  type StyleId,
} from './loops.ts';

const file = fakePackFile();
/** As it comes from the Mac. */
const sent = (pack: PackFile): unknown => JSON.parse(JSON.stringify(pack));
const parsed = (loops: readonly unknown[]) => parsePack({ ...file, loops });
const some = (style: StyleId, layer: PadLayer) =>
  file.loops.filter((loop) => loop.style === style && loop.layer === layer);

describe('the two rooms', () => {
  it('have tempos of 104.17 and 138.89 BPM', () => {
    const bpm = ({ beatFrames }: { beatFrames: number }) => (60 * SAMPLE_RATE) / beatFrames;
    expect(bpm(ROOMS.slow)).toBeCloseTo(104.17, 2);
    expect(bpm(ROOMS.fast)).toBeCloseTo(138.89, 2);
  });

  it('meet after 3 slow and 4 fast bars', () => {
    expect(3 * BAR_BEATS * ROOMS.slow.beatFrames).toBe(331_776);
    expect(4 * BAR_BEATS * ROOMS.fast.beatFrames).toBe(331_776);
  });

  it('share an echo of one fast beat, which is three quarters of a slow one', () => {
    expect(ECHO_S).toBe(0.432);
    expect(ECHO_S * SAMPLE_RATE).toBeCloseTo(0.75 * ROOMS.slow.beatFrames, 6);
  });
});

describe('the memory of a loop', () => {
  const loop: Sound = {
    ...{ id: 'a'.repeat(16), room: 'fast', beats: LOOP_BEATS },
    ...{ lead: 4_800, tail: 4_800, channels: 1, once: false },
  };

  it('is 2.7 MB in the fast room and 3.6 MB in the slow one, and twice that in stereo', () => {
    expect(bytesOf(loop)).toBe(2_692_608);
    expect(bytesOf({ ...loop, channels: 2 })).toBe(5_385_216);
    expect(bytesOf({ ...loop, room: 'slow' })).toBe(3_577_344);
    expect(bytesOf({ ...loop, room: 'slow', channels: 2 })).toBe(7_154_688);
  });

  it('counts the pickup and the ending of a voice', () => {
    expect(bytesOf({ ...loop, lead: 46_272, tail: 46_272 })).toBe((663_552 + 92_544) * 4);
  });
});

describe('a pack from the Mac', () => {
  it('is taken over whole, with what follows from style and layer', () => {
    const { loops, effects, styles } = parsePack(sent(file))!;
    expect(styles).toEqual(STYLES);
    expect([...loops.keys()]).toEqual(file.loops.map(({ id }) => id));
    expect(effects.size).toBe(8);
    for (const loop of file.loops) expect(loops.get(loop.id)).toMatchObject(loop);
    expect(loops.get(some('cumbia', 'drums')[0]!.id)).toMatchObject({
      ...{ room: 'slow', beats: 32, once: false, bed: null, over: [], enters: [] },
    });
    expect(loops.get(some('rock', 'voice')[0]!.id)).toMatchObject({
      ...{ room: 'fast', beats: 32, once: true },
    });
    expect([...effects.values()].every(({ once }) => once)).toBe(true);
  });

  it('is none in another version, for other tempos, or when it is something else', () => {
    expect(parsePack({ ...file, version: 2 })).toBeNull();
    expect(parsePack({ ...file, beatFrames: { slow: 27_648, fast: 22_050 } })).toBeNull();
    expect(parsePack({ ...file, beatFrames: undefined })).toBeNull();
    expect(parsePack({ ...file, loops: 'many' })).toBeNull();
    for (const json of [null, undefined, 'pack', 7, [], {}]) expect(parsePack(json)).toBeNull();
  });

  it.each<[string, unknown]>([
    ['an id that is too short', { id: 'abc' }],
    ['an id with a path in it', { id: '../../pack.json0' }],
    ['a style from later', { style: 'jazz' }],
    ['a layer that has no pad', { layer: 'fx' }],
    ['no title', { song: undefined }],
    ['half a bar', { bar: 2.5 }],
    ['a pickup before nothing', { lead: -1 }],
    ['too many channels', { channels: 6 }],
    ['a bed that is no name', { bed: 7 }],
    ['a list with something else in it', { over: [null] }],
  ])('leaves out a loop with %s, and keeps the rest', (_, change) => {
    const [first, ...rest] = file.loops;
    const { loops, styles } = parsed([{ ...first, ...(change as object) }, null, 'loop', ...rest])!;
    expect(loops.size).toBe(rest.length);
    expect(styles).toEqual(STYLES);
  });

  it('leaves out effects that it does not understand', () => {
    const [first, ...rest] = file.effects;
    for (const change of [{ room: 'hall' }, { kind: 'laser' }, { beats: 0 }, { id: '' }])
      expect(
        parsePack({ ...file, effects: [{ ...first, ...change }, ...rest] })!.effects.size,
      ).toBe(7);
    expect(parsePack({ ...file, effects: undefined })!.effects.size).toBe(0);
  });

  it('lets a voice come in at both halves, and only in bars that it has', () => {
    const voice = some('metal', 'voice')[0]!;
    const entersWith = (enters?: readonly number[]) =>
      parsed(file.loops.map((loop) => (loop === voice ? { ...loop, enters } : loop)))!.loops.get(
        voice.id,
      )!.enters;
    expect(entersWith([6, 2, 2, 8])).toEqual([0, 2, 4, 6]);
    expect(entersWith(undefined)).toEqual([0, 4]);
  });

  it('has no bed without both its bass and its band, and nothing that fits only there', () => {
    const [bass] = some('tropical', 'bass');
    const { loops } = parsed(file.loops.filter((loop) => loop !== bass))!;
    const left = [...loops.values()];
    expect(left.some(({ bed }) => bed === bass!.bed)).toBe(false);
    expect(left.some(({ over }) => over.includes(bass!.bed!))).toBe(false);
    // Only the band goes with it: whatever fitted there fits some other bed as well.
    expect(loops.size).toBe(file.loops.length - 2);
  });

  it('leaves out a voice that fits no bed of its own room', () => {
    const voice = some('rock', 'voice')[0]!;
    const fitting = (over: readonly string[]) => {
      const loops = file.loops.map((loop) => (loop === voice ? { ...loop, over } : loop));
      return parsed(loops)!.loops.get(voice.id);
    };
    const slowBed = some('cumbia', 'band')[0]!.bed!;
    const fastBed = some('metal', 'band')[0]!.bed!;
    expect(fitting([])).toBeUndefined();
    expect(fitting([slowBed, 'unknown-8'])).toBeUndefined();
    expect(fitting([slowBed, fastBed])!.over).toEqual([fastBed]);
  });
});

describe('a style with too few loops', () => {
  /** Only so many of a layer are left in a style. */
  const keepOnly = (count: number, style: StyleId, layer: PadLayer, loops = file.loops) => {
    const kept = loops.filter((loop) => loop.style === style && loop.layer === layer);
    return loops.filter((loop) => !kept.includes(loop) || kept.indexOf(loop) < count);
  };

  it.each<[PadLayer, number]>([
    ['drums', 5],
    ['shakers', 4],
    ['band', 6],
    ['riff', 4],
    ['voice', 6],
  ])('takes no part when it has fewer %s than %i', (layer, enough) => {
    expect(parsed(keepOnly(enough, 'metal', layer))!.styles).toEqual(STYLES);
    const pack = parsed(keepOnly(enough - 1, 'metal', layer))!;
    expect(pack.styles).toEqual(STYLES.filter((style) => style !== 'metal'));
    // Nobody plays a guest of it, or over one of its beds.
    const beds = new Set(some('metal', 'band').map(({ bed }) => bed));
    for (const { style, over } of pack.loops.values()) {
      expect(style).not.toBe('metal');
      expect(over.some((bed) => beds.has(bed))).toBe(false);
    }
  });

  it('can take another one with it, whose voices sang only over its beds', () => {
    const beds = some('metal', 'band').map(({ bed }) => bed!);
    const leaning = file.loops.map((loop): LoopFile =>
      loop.style === 'rock' && loop.layer === 'voice' ? { ...loop, over: beds } : loop,
    );
    expect(parsed(leaning)!.styles).toEqual(STYLES);
    const others = STYLES.filter((style) => style !== 'metal' && style !== 'rock');
    expect(parsed(keepOnly(0, 'metal', 'drums', leaning))!.styles).toEqual(others);
  });

  it('is no loss as long as two are left', () => {
    const only = (...styles: StyleId[]) =>
      parsed(file.loops.filter(({ style }) => styles.includes(style)));
    expect(only('rock', 'cumbia')!.styles).toEqual(['rock', 'cumbia']);
    expect(only('rock')).toBeNull();
    expect(only()).toBeNull();
  });
});
