import { isSame } from '../lib/same.ts';
import type { Feel } from '../track.ts';

/**
 * What can sound at once: one loop in each. Kick, snare and hats are the drums of a song taken apart: snare is all that is
 * neither a kick nor a hat, so claps, rims and congas too. `perc` is the drums of another song without their kick. `fx` is
 * for the rises and hits that we made ourselves.
 */
export const LAYERS = [
  'kick',
  'snare',
  'hats',
  'perc',
  'bass',
  'band',
  'riff',
  'voice',
  'fx',
] as const;
export type Layer = (typeof LAYERS)[number];
/** The ones with a pad of their own. */
export type PadLayer = Exclude<Layer, 'fx'>;
export const PAD_LAYERS: readonly PadLayer[] = LAYERS.filter((layer) => layer !== 'fx');
export const DRUM_LAYERS = ['kick', 'snare', 'hats', 'perc'] as const;
export type DrumLayer = (typeof DRUM_LAYERS)[number];
export const isDrum = (layer: Layer): layer is DrumLayer =>
  DRUM_LAYERS.some((drum) => drum === layer);
/** The two halves of a bed. */
export const isInBed = (layer: Layer): layer is 'bass' | 'band' =>
  layer === 'bass' || layer === 'band';
/** These have to fit the bed. */
export const liesOver = (layer: Layer): layer is 'riff' | 'voice' =>
  layer === 'riff' || layer === 'voice';

export const SAMPLE_RATE = 48_000;
export const BAR_BEATS = 4;
/** Every phrase but the hinge between two rooms has 8 bars, and so has every loop but those of the drums. */
export const LOOP_BEATS = 32;
/** Drums say all they have to say in 4 bars, and take half the memory. */
export const DRUM_BEATS = 16;
export const beatsOf = (layer: PadLayer): number => (isDrum(layer) ? DRUM_BEATS : LOOP_BEATS);

/**
 * Five tempos. Four of them are two pairs, in which 3 bars of the slower room last as long as 4 of the faster one, so the
 * two share their echo.
 */
export type RoomId = 'dembow' | 'slow' | 'house' | 'fast' | 'rush';
export interface Room {
  readonly beatFrames: number;
  readonly feel: Feel;
  /** A quarter in the faster room of a pair and a dotted eighth in the slower one: in time on both sides of the hinge. */
  readonly echoS: number;
}
/** From the slowest to the fastest. */
export const ROOMS: Readonly<Record<RoomId, Room>> = {
  /** 93.75 BPM. */
  dembow: { beatFrames: 30_720, feel: 'straight', echoS: 23_040 / SAMPLE_RATE },
  /** 104.17 BPM. Its songs are moved to F major or D minor. */
  slow: { beatFrames: 27_648, feel: 'straight', echoS: 20_736 / SAMPLE_RATE },
  /** 125 BPM. */
  house: { beatFrames: 23_040, feel: 'straight', echoS: 23_040 / SAMPLE_RATE },
  /** 138.89 BPM. Its songs are moved to G major or E minor. */
  fast: { beatFrames: 20_736, feel: 'straight', echoS: 20_736 / SAMPLE_RATE },
  /** 156.25 BPM. */
  rush: { beatFrames: 18_432, feel: 'straight', echoS: 18_432 / SAMPLE_RATE },
};
export const ROOM_IDS = Object.keys(ROOMS) as readonly RoomId[];
export const bpmOf = (room: RoomId): number => (60 * SAMPLE_RATE) / ROOMS[room].beatFrames;

export const STYLES = [
  ...(['rock', 'metal', 'metalcore', 'dubstep'] as const),
  ...(['rave', 'electronic', 'house', 'funk'] as const),
  ...(['tropical', 'cumbia', 'vallenato', 'salsa', 'reggaeton', 'dembow'] as const),
] as const;
export type StyleId = (typeof STYLES)[number];
export interface Style {
  readonly name: string;
  /** From calm, 0, to wild, 1. */
  readonly heat: number;
  /** Where the DJ goes from here when it leaves the genre. Any other one would be a jump. */
  readonly near: readonly StyleId[];
}
export const STYLE: Readonly<Record<StyleId, Style>> = {
  rock: { name: 'Rock', heat: 0.5, near: ['metalcore', 'metal', 'rave', 'tropical'] },
  metal: { name: 'Metal', heat: 0.85, near: ['metalcore', 'rock', 'dubstep', 'rave'] },
  metalcore: { name: 'Metalcore', heat: 0.9, near: ['metal', 'dubstep', 'rock'] },
  /** Half as fast as it counts, and heavy. */
  dubstep: { name: 'Dubstep', heat: 0.8, near: ['metalcore', 'rave', 'metal', 'electronic'] },
  /** Hard electro and big beat. */
  rave: { name: 'Rave', heat: 0.7, near: ['dubstep', 'house', 'funk', 'metal', 'electronic'] },
  /** The calm one. */
  electronic: { name: 'Electronic', heat: 0.1, near: ['house', 'rave', 'dubstep', 'rock'] },
  house: { name: 'House', heat: 0.3, near: ['funk', 'electronic', 'rave', 'dembow', 'tropical'] },
  /** House with the bass of a funk band. */
  funk: { name: 'Funk', heat: 0.45, near: ['house', 'rave', 'tropical'] },
  tropical: {
    ...{ name: 'Tropical', heat: 0.45 },
    near: ['cumbia', 'vallenato', 'salsa', 'reggaeton', 'house'],
  },
  cumbia: { name: 'Cumbia', heat: 0.35, near: ['reggaeton', 'tropical', 'vallenato', 'salsa'] },
  vallenato: { name: 'Vallenato', heat: 0.3, near: ['salsa', 'cumbia', 'tropical'] },
  salsa: { name: 'Salsa', heat: 0.5, near: ['vallenato', 'tropical', 'cumbia'] },
  reggaeton: { name: 'Reggaeton', heat: 0.4, near: ['dembow', 'cumbia'] },
  dembow: { name: 'Dembow', heat: 0.55, near: ['reggaeton', 'house'] },
};

/** A genre in one of its tempos. A variation lives in one, and so does every loop. */
export interface Home {
  readonly style: StyleId;
  readonly room: RoomId;
}
export const isOneHome = (a: Home, b: Home): boolean => a.style === b.style && a.room === b.room;
const HOMES = STYLES.flatMap((style) => ROOM_IDS.map((room): Home => ({ style, room })));

/** 16 characters out of A-Z, a-z, 0-9, `_` and `-`. Another content has another id, so a file never changes. */
export type SoundId = string;

/** All that the player has to know of a file: `[lead][beats][tail]`, 48 kHz. */
export interface Sound {
  readonly id: SoundId;
  readonly room: RoomId;
  readonly beats: number;
  /**
   * Frames before the first beat. In a loop that goes round it is the end of the loop once more, and the tail is its
   * beginning. For what sounds `once` it is the pickup, and the tail is the ending.
   */
  readonly lead: number;
  readonly tail: number;
  readonly channels: 1 | 2;
  /** Voices and effects: each pass is started for itself, with its pickup and its ending. */
  readonly once: boolean;
}

export interface Loop extends Sound {
  readonly style: StyleId;
  readonly layer: PadLayer;
  /** Title of the song it was cut from, to be shown. */
  readonly song: string;
  readonly songId: string;
  /** Of the song, counted from 0. */
  readonly bar: number;
  /**
   * Bass and band of the same bars share it: they carry the harmony together. A voice of these bars has it too, as long
   * as they are in the pack.
   */
  readonly bed: string | null;
  /** Voices and riffs: the beds of their room that they fit, as measured on the Mac. Empty for the others. */
  readonly over: readonly string[];
  /** Voices: the bars of the loop in which a sung line begins. Always holds 0 and 4. Empty for the others. */
  readonly enters: readonly number[];
}

export interface Effect extends Sound {
  /** `rise` ends where the hit begins. */
  readonly kind: 'rise' | 'hit';
}

export interface Pack {
  readonly loops: ReadonlyMap<SoundId, Loop>;
  readonly effects: ReadonlyMap<SoundId, Effect>;
  /** The ones with enough loops in some room, in the order of `STYLES`. */
  readonly styles: readonly StyleId[];
  /** Where each of them has enough, from the slowest to the fastest. The loops of any other room are left out. */
  readonly rooms: ReadonlyMap<StyleId, readonly RoomId[]>;
}

/** A loop as the Mac writes it: without what follows from its layer, such as its length. */
export type LoopFile = Omit<Loop, 'once' | 'beats' | 'bed' | 'over' | 'enters'> &
  Partial<Pick<Loop, 'bed' | 'over' | 'enters'>>;

/** `pack.json` as the Mac writes it. `parsePack` adds what follows from the rest. */
export interface PackFile {
  readonly version: 3;
  /** Has to be that of `ROOMS`. A pack for other tempos is no pack. */
  readonly beatFrames: Readonly<Record<RoomId, number>>;
  readonly loops: readonly LoopFile[];
  readonly effects: readonly Omit<Effect, 'once'>[];
}

/** What the listener can swap in the variation that comes next: one song for each. */
export const PARTS = ['drums', 'hats', 'perc', 'bed', 'riff', 'voice'] as const;
export type Part = (typeof PARTS)[number];
export const LAYERS_OF: Readonly<Record<Part, readonly PadLayer[]>> = {
  drums: ['kick', 'snare'],
  hats: ['hats'],
  perc: ['perc'],
  bed: ['bass', 'band'],
  riff: ['riff'],
  voice: ['voice'],
};

/** So many loops a genre needs at least in a tempo to be played there. Bands are counted with their basses. */
export const ENOUGH: Readonly<Record<Exclude<PadLayer, 'bass'>, number>> = {
  kick: 4,
  snare: 4,
  hats: 4,
  perc: 3,
  band: 5,
  riff: 3,
  voice: 5,
};

/** Leaves out loops it does not understand, and genres in tempos where they have too few. Null when nothing is left. */
export function parsePack(json: unknown): Pack | null {
  if (!isObject(json) || json.version !== 3 || !isSame(json.beatFrames, BEAT_FRAMES)) return null;
  const loops = playable(listOf(json.loops).flatMap((file) => loopOf(file) ?? []));
  if (!loops.length) return null;
  const homes = HOMES.filter((home) => loops.some((loop) => isOneHome(loop, home)));
  const roomsOf = (id: StyleId) => homes.flatMap(({ style, room }) => (style === id ? [room] : []));
  const styles = STYLES.filter((style) => roomsOf(style).length > 0);
  const effects = listOf(json.effects).flatMap((file) => effectOf(file) ?? []);
  return {
    ...{ loops: byId(loops), effects: byId(effects), styles },
    rooms: new Map(styles.map((style) => [style, roomsOf(style)])),
  };
}

/** Everywhere the DJ can go, in the order of `STYLES` and from the slowest tempo to the fastest. */
export const homesIn = ({ rooms }: Pack): readonly Home[] =>
  [...rooms].flatMap(([style, its]) => its.map((room) => ({ style, room })));

/** Decoded: 4 bytes for each frame and channel. */
export function bytesOf({ room, beats, lead, tail, channels }: Sound): number {
  return (lead + beats * ROOMS[room].beatFrames + tail) * channels * 4;
}

export const BEAT_FRAMES = Object.fromEntries(
  ROOM_IDS.map((id) => [id, ROOMS[id].beatFrames]),
) as PackFile['beatFrames'];
const SOUND_ID = /^[\w-]{16}$/;
/** A voice can come in at the start of either half, whatever the file says. */
const HALVES = [0, 4];

/**
 * What is left when everything has what it needs: a bed its bass and its band, a voice or a riff a bed that it fits, and
 * a genre enough of each in a tempo. What goes can be what something else needed, so it looks again until nothing goes.
 */
function playable(loops: readonly Loop[]): readonly Loop[] {
  const paired = withPartners(loops);
  const homes = HOMES.map((home) => paired.filter((loop) => isOneHome(loop, home)));
  const enough = new Set(homes.filter(isEnough).flat());
  const kept = paired.filter((loop) => enough.has(loop));
  return kept.length < loops.length ? playable(kept) : kept;
}

function withPartners(loops: readonly Loop[]): readonly Loop[] {
  const byBed = (part: PadLayer) =>
    new Map(loops.flatMap((loop) => (loop.layer === part ? [[loop.bed, loop]] : [])));
  const [basses, bands] = [byBed('bass'), byBed('band')];
  const homeOf = (bed: string | null): Home | null => {
    const [bass, band] = [basses.get(bed), bands.get(bed)];
    return bed !== null && bass && band && isOneHome(bass, band) ? band : null;
  };
  return loops.flatMap((loop) => {
    const home = homeOf(loop.bed);
    const bed = home && isOneHome(home, loop) ? loop.bed : null;
    const over = loop.over.filter((id) => homeOf(id)?.room === loop.room);
    const isAlone = isInBed(loop.layer) ? bed === null : liesOver(loop.layer) && !over.length;
    return isAlone ? [] : [{ ...loop, bed, over }];
  });
}

function isEnough(loops: readonly Loop[]): boolean {
  return PAD_LAYERS.every(
    (part) => part === 'bass' || loops.filter(({ layer }) => layer === part).length >= ENOUGH[part],
  );
}

function loopOf(json: unknown): Loop | null {
  const sound = soundOf(json);
  if (!sound) return null;
  const { style, room, layer, song, songId, bar } = json as Fields;
  const { bed = null, over = [], enters = [] } = json as Fields;
  if (!isOneOf(STYLES, style) || !isOneOf(ROOM_IDS, room) || !isOneOf(PAD_LAYERS, layer))
    return null;
  if (!isText(song) || !isText(songId) || !isCount(bar)) return null;
  if (!(bed === null || isText(bed)) || !isListOf(over, isText) || !isListOf(enters, isCount))
    return null;
  const isVoice = layer === 'voice';
  const entries = new Set([...HALVES, ...enters.filter((at) => at * BAR_BEATS < LOOP_BEATS)]);
  return {
    ...sound,
    ...{ style, room, layer, song, songId, bar, bed },
    beats: beatsOf(layer),
    once: isVoice,
    over: liesOver(layer) ? over : [],
    enters: isVoice ? [...entries].sort((a, b) => a - b) : [],
  };
}

function effectOf(json: unknown): Effect | null {
  const sound = soundOf(json);
  if (!sound) return null;
  const { room, kind, beats } = json as Fields;
  if (!isOneOf(ROOM_IDS, room) || !isOneOf(['rise', 'hit'] as const, kind)) return null;
  return isCount(beats) && beats > 0 ? { ...sound, room, kind, beats, once: true } : null;
}

type Fields = Readonly<Record<string, unknown>>;

function soundOf(json: unknown): Pick<Sound, 'id' | 'lead' | 'tail' | 'channels'> | null {
  if (!isObject(json)) return null;
  const { id, lead, tail, channels } = json;
  if (!isText(id) || !SOUND_ID.test(id) || !isCount(lead) || !isCount(tail)) return null;
  return channels === 1 || channels === 2 ? { id, lead, tail, channels } : null;
}

const byId = <T extends Sound>(sounds: readonly T[]): ReadonlyMap<SoundId, T> =>
  new Map(sounds.map((sound) => [sound.id, sound]));

const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null;
const isText = (value: unknown): value is string => typeof value === 'string';
const isCount = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 0;
const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const isListOf = <T>(value: unknown, is: (item: unknown) => item is T): value is readonly T[] =>
  Array.isArray(value) && value.every(is);
const isOneOf = <T>(options: readonly T[], value: unknown): value is T =>
  options.some((option) => option === value);
