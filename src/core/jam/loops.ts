import { isSame } from '../lib/same.ts';
import type { Feel } from '../track.ts';

/** What can sound at once: one loop in each. `fx` is for the rises and hits that we made ourselves. */
export const LAYERS = ['drums', 'shakers', 'bass', 'band', 'riff', 'voice', 'fx'] as const;
export type Layer = (typeof LAYERS)[number];
/** The ones with a pad of their own. */
export type PadLayer = Exclude<Layer, 'fx'>;
export const PAD_LAYERS: readonly PadLayer[] = LAYERS.filter((layer) => layer !== 'fx');

export const SAMPLE_RATE = 48_000;
export const BAR_BEATS = 4;
/** Every loop, and every phrase but the hinge between two rooms, has 8 bars. */
export const LOOP_BEATS = 32;

/** Two tempos with one common pulse of 6,912 frames: 3 bars of the slow room last as long as 4 of the fast one. */
export type RoomId = 'slow' | 'fast';
export interface Room {
  readonly beatFrames: number;
  readonly feel: Feel;
}
export const ROOMS: Readonly<Record<RoomId, Room>> = {
  /** 104.17 BPM. Its songs are moved to F major or D minor. */
  slow: { beatFrames: 27_648, feel: 'straight' },
  /** 138.89 BPM. Its songs are moved to G major or E minor. */
  fast: { beatFrames: 20_736, feel: 'straight' },
};
/** A quarter in the fast room and a dotted eighth in the slow one, so an echo is in time on both sides of the hinge. */
export const ECHO_S = 20_736 / SAMPLE_RATE;

export const STYLES = [
  'rock',
  'metal',
  'metalcore',
  'electronic',
  'tropical',
  'cumbia',
  'reggaeton',
] as const;
export type StyleId = (typeof STYLES)[number];
export interface Style {
  readonly name: string;
  readonly room: RoomId;
  /** From calm, 0, to wild, 1. Neighbours follow each other more often. */
  readonly heat: number;
}
export const STYLE: Readonly<Record<StyleId, Style>> = {
  rock: { name: 'Rock', room: 'fast', heat: 0.5 },
  metal: { name: 'Metal', room: 'fast', heat: 0.85 },
  metalcore: { name: 'Metalcore', room: 'fast', heat: 0.9 },
  electronic: { name: 'Electronic', room: 'fast', heat: 0.1 },
  tropical: { name: 'Tropical', room: 'fast', heat: 0.45 },
  cumbia: { name: 'Cumbia', room: 'slow', heat: 0.35 },
  reggaeton: { name: 'Reggaeton', room: 'slow', heat: 0.4 },
};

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
  /** The ones with enough loops, in the order of `STYLES`. */
  readonly styles: readonly StyleId[];
}

/** A loop as the Mac writes it: 8 bars, and without what follows from its style and layer. */
export type LoopFile = Omit<Loop, 'room' | 'once' | 'beats' | 'bed' | 'over' | 'enters'> &
  Partial<Pick<Loop, 'bed' | 'over' | 'enters'>>;

/** `pack.json` as the Mac writes it. `parsePack` adds what follows from the rest. */
export interface PackFile {
  readonly version: 1;
  /** Has to be that of `ROOMS`. A pack for other tempos is no pack. */
  readonly beatFrames: Readonly<Record<RoomId, number>>;
  readonly loops: readonly LoopFile[];
  readonly effects: readonly Omit<Effect, 'once'>[];
}

/** So many loops a style needs at least to take part. Bands are counted with their basses. */
export const ENOUGH: Readonly<Record<Exclude<PadLayer, 'bass'>, number>> = {
  drums: 5,
  shakers: 4,
  band: 6,
  riff: 4,
  voice: 6,
};

/** Leaves out loops it does not understand and styles with too few. Null when fewer than two styles are left. */
export function parsePack(json: unknown): Pack | null {
  if (!isObject(json) || json.version !== 1 || !isSame(json.beatFrames, BEAT_FRAMES)) return null;
  const loops = playable(listOf(json.loops).flatMap((file) => loopOf(file) ?? []));
  const styles = STYLES.filter((id) => loops.some(({ style }) => style === id));
  if (styles.length < 2) return null;
  const effects = listOf(json.effects).flatMap((file) => effectOf(file) ?? []);
  return { loops: byId(loops), effects: byId(effects), styles };
}

/** Decoded: 4 bytes for each frame and channel. */
export function bytesOf({ room, beats, lead, tail, channels }: Sound): number {
  return (lead + beats * ROOMS[room].beatFrames + tail) * channels * 4;
}

const BEAT_FRAMES: PackFile['beatFrames'] = {
  slow: ROOMS.slow.beatFrames,
  fast: ROOMS.fast.beatFrames,
};
const SOUND_ID = /^[\w-]{16}$/;
/** A voice can come in at the start of either half, whatever the file says. */
const HALVES = [0, 4];

/**
 * What is left when everything has what it needs: a bed its bass and its band, a voice or a riff a bed that it fits, and
 * a style enough of each. What goes can be what something else needed, so it looks again until nothing goes.
 */
function playable(loops: readonly Loop[]): readonly Loop[] {
  const paired = withPartners(loops);
  const styles = STYLES.filter((id) => isEnough(paired.filter(({ style }) => style === id)));
  const kept = paired.filter(({ style }) => styles.includes(style));
  return kept.length < loops.length ? playable(kept) : kept;
}

function withPartners(loops: readonly Loop[]): readonly Loop[] {
  const stylesByBed = (part: PadLayer) =>
    new Map(loops.flatMap(({ layer, bed, style }) => (layer === part ? [[bed, style]] : [])));
  const [basses, bands] = [stylesByBed('bass'), stylesByBed('band')];
  const roomOf = (bed: string | null): RoomId | null => {
    const style = bands.get(bed);
    return bed !== null && style && basses.get(bed) === style ? STYLE[style].room : null;
  };
  return loops.flatMap((loop) => {
    const bed = roomOf(loop.bed) ? loop.bed : null;
    const over = loop.over.filter((id) => roomOf(id) === loop.room);
    const isAlone = isInBed(loop.layer) ? bed === null : liesOver(loop.layer) && !over.length;
    return isAlone ? [] : [{ ...loop, bed, over }];
  });
}

const isInBed = (layer: PadLayer) => layer === 'bass' || layer === 'band';
const liesOver = (layer: PadLayer) => layer === 'voice' || layer === 'riff';

function isEnough(loops: readonly Loop[]): boolean {
  return PAD_LAYERS.every(
    (part) => part === 'bass' || loops.filter(({ layer }) => layer === part).length >= ENOUGH[part],
  );
}

function loopOf(json: unknown): Loop | null {
  const sound = soundOf(json);
  if (!sound) return null;
  const { style, layer, song, songId, bar, bed = null, over = [], enters = [] } = json as Fields;
  if (!isOneOf(STYLES, style) || !isOneOf(PAD_LAYERS, layer)) return null;
  if (!isText(song) || !isText(songId) || !isCount(bar)) return null;
  if (!(bed === null || isText(bed)) || !isListOf(over, isText) || !isListOf(enters, isCount))
    return null;
  const isVoice = layer === 'voice';
  const entries = new Set([...HALVES, ...enters.filter((at) => at * BAR_BEATS < LOOP_BEATS)]);
  return {
    ...sound,
    ...{ style, layer, song, songId, bar, bed },
    room: STYLE[style].room,
    beats: LOOP_BEATS,
    once: isVoice,
    over: liesOver(layer) ? over : [],
    enters: isVoice ? [...entries].sort((a, b) => a - b) : [],
  };
}

function effectOf(json: unknown): Effect | null {
  const sound = soundOf(json);
  if (!sound) return null;
  const { room, kind, beats } = json as Fields;
  if (!isOneOf(['slow', 'fast'] as const, room) || !isOneOf(['rise', 'hit'] as const, kind))
    return null;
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
