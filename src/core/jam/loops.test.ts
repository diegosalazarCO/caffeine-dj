import { describe, expect, it } from 'vitest';
import { fakePackFile } from './fake-pack.ts';
import {
  BAR_BEATS,
  BEAT_FRAMES,
  beatsOf,
  bpmOf,
  bytesOf,
  homesIn,
  LOOP_BEATS,
  PAD_LAYERS,
  parsePack,
  ROOM_IDS,
  ROOMS,
  SAMPLE_RATE,
  STYLE,
  STYLES,
  type LoopFile,
  type PackFile,
  type PadLayer,
  type RoomId,
  type Sound,
  type StyleId,
} from './loops.ts';

const file = fakePackFile();
/** As it comes from the Mac. */
const sent = (pack: PackFile): unknown => JSON.parse(JSON.stringify(pack));
const parsed = (loops: readonly unknown[]) => parsePack({ ...file, loops });
/** In one tempo, or in all that the genre has. */
const some = (style: StyleId, layer: PadLayer, room?: RoomId) =>
  file.loops.filter(
    (loop) => loop.style === style && loop.layer === layer && (!room || loop.room === room),
  );

describe('the five rooms', () => {
  it('go from the slowest to the fastest: 93.75, 104.17, 125, 138.89 and 156.25 BPM', () => {
    expect(ROOM_IDS).toEqual(['dembow', 'slow', 'house', 'fast', 'rush']);
    expect(ROOM_IDS.map((room) => bpmOf(room).toFixed(2))).toEqual([
      ...['93.75', '104.17', '125.00', '138.89', '156.25'],
    ]);
  });

  it.each([
    ['slow', 'fast', 331_776, 0.432],
    ['dembow', 'house', 368_640, 0.48],
  ] as const)('meet after 3 bars of %s and 4 of %s, and share an echo', (a, b, frames, echoS) => {
    const [slower, faster] = [ROOMS[a], ROOMS[b]];
    expect(3 * BAR_BEATS * slower.beatFrames).toBe(frames);
    expect(4 * BAR_BEATS * faster.beatFrames).toBe(frames);
    expect([slower.echoS, faster.echoS]).toEqual([echoS, echoS]);
    // One beat of the faster one, and three quarters of one in the slower one.
    expect(echoS * SAMPLE_RATE).toBeCloseTo(faster.beatFrames, 6);
    expect(echoS * SAMPLE_RATE).toBeCloseTo(0.75 * slower.beatFrames, 6);
  });
});

describe('the styles that are near', () => {
  it('lead from each one to every other one in the end, and never to itself', () => {
    for (const style of STYLES) {
      expect(STYLE[style].near).not.toContain(style);
      const reached = new Set<StyleId>([style]);
      for (const each of reached) for (const next of STYLE[each].near) reached.add(next);
      expect(reached.size).toBe(STYLES.length);
    }
  });
});

describe('the length of a loop', () => {
  it('is 4 bars for drums and 8 bars for all else', () => {
    expect(PAD_LAYERS.filter((layer) => beatsOf(layer) === 16)).toEqual([
      ...['kick', 'snare', 'hats', 'perc'],
    ]);
    expect(PAD_LAYERS.filter((layer) => beatsOf(layer) === 32)).toEqual([
      ...['bass', 'band', 'riff', 'voice'],
    ]);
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

  it('is 3.0 MB in the house room and 4.0 MB in the dembow one, and half of that for drums', () => {
    expect(bytesOf({ ...loop, room: 'house' })).toBe(2_987_520);
    expect(bytesOf({ ...loop, room: 'dembow' })).toBe(3_970_560);
    expect(bytesOf({ ...loop, room: 'dembow', beats: 16 })).toBe(2_004_480);
  });

  it('counts the pickup and the ending of a voice', () => {
    expect(bytesOf({ ...loop, lead: 46_272, tail: 46_272 })).toBe((663_552 + 92_544) * 4);
  });
});

describe('a pack from the Mac', () => {
  it('is taken over whole, with what follows from style and layer', () => {
    const { loops, effects, styles, rooms } = parsePack(sent(file))!;
    expect(styles).toEqual(STYLES);
    expect(rooms.get('metal')).toEqual(['dembow', 'house', 'fast', 'rush']);
    expect(rooms.get('rave')).toEqual(['house', 'fast', 'rush']);
    expect(rooms.get('cumbia')).toEqual(['slow']);
    expect([...loops.keys()]).toEqual(file.loops.map(({ id }) => id));
    expect(effects.size).toBe(4 * ROOM_IDS.length);
    for (const loop of file.loops) expect(loops.get(loop.id)).toMatchObject(loop);
    expect(loops.get(some('cumbia', 'kick')[0]!.id)).toMatchObject({
      ...{ room: 'slow', beats: 16, once: false, bed: null, over: [], enters: [] },
    });
    expect(loops.get(some('rock', 'voice')[0]!.id)).toMatchObject({
      ...{ room: 'fast', beats: 32, once: true },
    });
    expect([...effects.values()].every(({ once }) => once)).toBe(true);
  });

  it('is none in another version, for other tempos, or when it is something else', () => {
    expect(parsePack({ ...file, version: 1 })).toBeNull();
    expect(parsePack({ ...file, beatFrames: { ...BEAT_FRAMES, fast: 22_050 } })).toBeNull();
    expect(parsePack({ ...file, beatFrames: undefined })).toBeNull();
    expect(parsePack({ ...file, loops: 'many' })).toBeNull();
    for (const json of [null, undefined, 'pack', 7, [], {}]) expect(parsePack(json)).toBeNull();
  });

  it.each<[string, unknown]>([
    ['an id that is too short', { id: 'abc' }],
    ['an id with a path in it', { id: '../../pack.json0' }],
    ['a style from later', { style: 'jazz' }],
    ['a layer that has no pad', { layer: 'fx' }],
    ['no tempo', { room: undefined }],
    ['a tempo from later', { room: 'waltz' }],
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
      ).toBe(rest.length);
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
    const [fastBed, rushBed] = (['fast', 'rush'] as const).map(
      (room) => some('metal', 'band', room)[0]!.bed!,
    );
    expect(fitting([])).toBeUndefined();
    expect(fitting([slowBed, 'unknown-8'])).toBeUndefined();
    expect(fitting([slowBed, rushBed!, fastBed!])!.over).toEqual([fastBed]);
  });

  it('has no bed whose bass and band are in two tempos', () => {
    const [bass] = some('metal', 'bass', 'fast');
    const { loops } = parsed(
      file.loops.map((loop) => (loop === bass ? { ...loop, room: 'rush' } : loop)),
    )!;
    const left = [...loops.values()];
    expect(left.some(({ bed, over }) => [bed, ...over].includes(bass!.bed!))).toBe(false);
  });

  it('takes a bed that has one name in two tempos for the one of the last of them', () => {
    const [fast, rush] = (['fast', 'rush'] as const).map(
      (room) => some('metal', 'band', room)[0]!.bed!,
    );
    const { loops } = parsed(
      file.loops.map((loop) => (loop.bed === fast ? { ...loop, bed: rush } : loop)),
    )!;
    const its = [...loops.values()].filter(({ bed }) => bed === rush);
    expect(new Set(its.map(({ room }) => room))).toEqual(new Set(['rush']));
  });
});

describe('a genre with too few loops in one tempo', () => {
  /** Only so many of a layer are left of a genre in one tempo. */
  const keepOnly = (
    count: number,
    style: StyleId,
    room: RoomId,
    layer: PadLayer,
    loops = file.loops,
  ) => {
    const kept = some(style, layer, room);
    return loops.filter(({ id }) => {
      const at = kept.findIndex((loop) => loop.id === id);
      return at < count;
    });
  };
  const homes = homesIn(parsed(file.loops)!);
  const LAYERS: readonly (readonly [PadLayer, number])[] = [
    ['kick', 4],
    ['snare', 4],
    ['hats', 4],
    ['perc', 3],
    ['band', 5],
    ['riff', 3],
    ['voice', 5],
  ];

  it.each(LAYERS)('leaves that tempo out when it has fewer %s than %i there', (layer, enough) => {
    expect(homesIn(parsed(keepOnly(enough, 'metal', 'rush', layer))!)).toEqual(homes);
    // What it has in its other tempos does not count.
    const pack = parsed(keepOnly(enough - 1, 'metal', 'rush', layer))!;
    expect(pack.styles).toEqual(STYLES);
    expect(pack.rooms.get('metal')).toEqual(['dembow', 'house', 'fast']);
    expect(homesIn(pack)).toEqual(
      homes.filter(({ style, room }) => style !== 'metal' || room !== 'rush'),
    );
    // Nobody plays a guest of it, or over one of its beds.
    const beds = new Set(some('metal', 'band', 'rush').map(({ bed }) => bed));
    for (const { style, room, over } of pack.loops.values()) {
      expect(`${style} ${room}`).not.toBe('metal rush');
      expect(over.some((bed) => beds.has(bed))).toBe(false);
    }
  });

  it.each(LAYERS)('leaves the genre out when it was its only one: fewer %s than %i', (layer, n) => {
    expect(parsed(keepOnly(n, 'rock', 'fast', layer))!.styles).toEqual(STYLES);
    const pack = parsed(keepOnly(n - 1, 'rock', 'fast', layer))!;
    expect(pack.styles).toEqual(STYLES.filter((style) => style !== 'rock'));
    expect(pack.rooms.has('rock')).toBe(false);
  });

  it('can take another one with it, whose voices sang only over its beds', () => {
    const beds = some('metal', 'band', 'fast').map(({ bed }) => bed!);
    const leaning = file.loops.map((loop): LoopFile =>
      loop.style === 'rock' && loop.layer === 'voice' ? { ...loop, over: beds } : loop,
    );
    expect(homesIn(parsed(leaning)!)).toEqual(homes);
    const pack = parsed(keepOnly(0, 'metal', 'fast', 'kick', leaning))!;
    expect(pack.rooms.get('metal')).toEqual(['dembow', 'house', 'rush']);
    expect(pack.styles).toEqual(STYLES.filter((style) => style !== 'rock'));
  });

  it('is no loss as long as one is left', () => {
    const only = (...styles: StyleId[]) =>
      parsed(file.loops.filter(({ style }) => styles.includes(style)));
    expect(only('rock', 'cumbia')!.styles).toEqual(['rock', 'cumbia']);
    expect(only('house')!.styles).toEqual(['house']);
    expect(only()).toBeNull();
  });
});
