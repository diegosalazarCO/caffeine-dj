// A song of ours as notes. The figure hears any other song as twelve bands of its mixed sound and has to
// guess what is played. Of a song that we made ourselves every note is known, so a picture can show how it
// is played, and a DJ can change it later. Times are seconds from the start of the song's file.
import { asShare } from '../lib/share.ts';

/** What a part does in the song. It decides where its notes lie in the picture, see `ROLE_STRANDS`. */
export const ROLES = ['kick', 'bass', 'chords', 'tune', 'voice', 'drum', 'cymbal'] as const;
export type Role = (typeof ROLES)[number];

export interface Note {
  readonly atS: number;
  readonly lengthS: number;
  /** As MIDI, fractions allowed (a sung note), or null for a stroke without a pitch. */
  readonly midi: number | null;
  /** From 0 to 1. */
  readonly strength: number;
}

export interface Part {
  readonly name: string;
  readonly role: Role;
  /** In any order. */
  readonly notes: readonly Note[];
}

/** A curve over the song, in the order of time. Two points at one time are a step. */
export type Points = readonly (readonly [atS: number, share: number])[];

export interface Chord {
  readonly atS: number;
  /** As MIDI. None is a rest. */
  readonly notes: readonly number[];
}

export interface Sheet {
  readonly title: string;
  readonly bpm: number;
  readonly beatsPerBar: number;
  /** Where beat 0 is. */
  readonly firstBeatS: number;
  readonly lengthS: number;
  readonly parts: readonly Part[];
  /** How much sounds, from 0 to 1, over the song. */
  readonly fullness: Points;
  /** How much one waits for something, from 0 to 1. */
  readonly tension: Points;
  /** In the order of time. */
  readonly chords: readonly Chord[];
}

/**
 * A sheet is no longer than this, an hour. Nothing of ours is, so a longer one is a length in the wrong
 * unit, and the levels of its strands would take hundreds of megabytes.
 */
export const LONGEST_S = 3600;
/**
 * The slowest and the fastest tempo of a sheet. Music is counted from about 40 to 250 BPM. The room
 * beyond is for a song that its maker counts in half or in double time.
 */
export const SLOWEST_BPM = 20;
export const FASTEST_BPM = 400;
/** The most beats that a bar has. Nothing of ours has more than 12. */
export const MOST_BEATS = 32;
/** The highest note that MIDI has. The lowest is 0. */
export const HIGHEST_MIDI = 127;

/**
 * Checks plain data, as it comes out of a JSON file, and says what is wrong with it.
 *
 * A sheet is written by a script, so a fault in it is a fault of that script, and mending it here would
 * hide it. Only a strength is brought into its range, because a loud note is still a note. Points and
 * chords out of the order of time are refused and not sorted, for the same reason: two passages that
 * were joined the wrong way round would otherwise draw a curve that nobody wrote. A note that lies
 * outside the song is no fault: a last note may ring on after the file ends, and it is simply not drawn.
 * Fields that a sheet does not have are left out of the answer.
 *
 * Every number has bounds, because what reads a sheet does arithmetic with it: a number that is finite
 * and without measure, such as 1e308, turns into Infinity and then into NaN in the middle of a picture.
 * A time is not further outside the song than the song is long. Further away it is in the wrong unit.
 */
export function asSheet(value: unknown): Sheet {
  const sheet = fieldsOf(value, 'the sheet');
  // First, because every time is measured against it.
  const lengthS = lengthOf(sheet.lengthS, 'lengthS');
  return {
    title: textOf(sheet.title, 'title'),
    bpm: within(sheet.bpm, 'bpm', SLOWEST_BPM, FASTEST_BPM),
    beatsPerBar: within(sheet.beatsPerBar, 'beatsPerBar', 1, MOST_BEATS),
    firstBeatS: timeOf(sheet.firstBeatS, 'firstBeatS', lengthS),
    lengthS,
    parts: listOf(sheet.parts, 'parts').map((part, i) => partOf(part, `parts[${i}]`, lengthS)),
    fullness: pointsOf(sheet.fullness, 'fullness', lengthS),
    tension: pointsOf(sheet.tension, 'tension', lengthS),
    chords: inOrder(
      listOf(sheet.chords, 'chords').map((chord, i) => chordOf(chord, `chords[${i}]`, lengthS)),
      ({ atS }) => atS,
      'chords',
    ),
  };
}

/** The length of a song, or of a note: a pad may be held for all of a song, and ring on after it. */
function lengthOf(value: unknown, where: string): number {
  const lengthS = numberOf(value, where);
  if (lengthS < 0) refuse(where, '0 or more', lengthS);
  if (lengthS > LONGEST_S) refuse(where, `${LONGEST_S} or less, an hour`, lengthS);
  return lengthS;
}

/** A time in a song of this length, or as far before or after it as the song is long. */
function timeOf(value: unknown, where: string, lengthS: number): number {
  const wanted = `from ${-lengthS} to ${2 * lengthS}, no further outside the song than it is long`;
  return within(value, where, -lengthS, 2 * lengthS, wanted);
}

function partOf(value: unknown, where: string, lengthS: number): Part {
  const part = fieldsOf(value, where);
  if (!ROLES.some((role) => role === part.role))
    refuse(`${where}.role`, `one of ${ROLES.join(', ')}`, part.role);
  return {
    name: textOf(part.name, `${where}.name`),
    role: part.role as Role,
    notes: listOf(part.notes, `${where}.notes`).map((note, i) =>
      noteOf(note, `${where}.notes[${i}]`, lengthS),
    ),
  };
}

function noteOf(value: unknown, where: string, lengthS: number): Note {
  const note = fieldsOf(value, where);
  return {
    atS: timeOf(note.atS, `${where}.atS`, lengthS),
    lengthS: lengthOf(note.lengthS, `${where}.lengthS`),
    midi: note.midi === null ? null : midiOf(note.midi, `${where}.midi`, 'a number or null'),
    strength: asShare(numberOf(note.strength, `${where}.strength`)),
  };
}

function chordOf(value: unknown, where: string, lengthS: number): Chord {
  const chord = fieldsOf(value, where);
  return {
    atS: timeOf(chord.atS, `${where}.atS`, lengthS),
    notes: listOf(chord.notes, `${where}.notes`).map((note, i) =>
      midiOf(note, `${where}.notes[${i}]`),
    ),
  };
}

/** A note as MIDI numbers it, or between two of its keys. */
function midiOf(value: unknown, where: string, otherwise = 'a number'): number {
  numberOf(value, where, otherwise);
  return within(value, where, 0, HIGHEST_MIDI);
}

function pointsOf(value: unknown, where: string, lengthS: number): Points {
  const points = listOf(value, where).map((point, i) => {
    const at = `${where}[${i}]`;
    if (!Array.isArray(point) || point.length !== 2)
      refuse(at, 'a pair of a time and a share', point);
    const share = numberOf(point[1], `${at}[1]`);
    if (share < 0 || share > 1) refuse(`${at}[1]`, 'a share from 0 to 1', share);
    return [timeOf(point[0], `${at}[0]`, lengthS), share] as const;
  });
  return inOrder(points, ([atS]) => atS, where);
}

/** Refuses a list in which something comes before what stands in front of it. The same time twice is fine. */
function inOrder<T>(list: readonly T[], timeOf: (item: T) => number, where: string): readonly T[] {
  list.forEach((item, i) => {
    if (i > 0 && timeOf(item) < timeOf(list[i - 1]!))
      refuse(`${where}[${i}]`, `at or after ${where}[${i - 1}] in time`, timeOf(item));
  });
  return list;
}

type Fields = Record<string, unknown>;

function fieldsOf(value: unknown, where: string): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    refuse(where, 'an object', value);
  return value as Fields;
}

function listOf(value: unknown, where: string): readonly unknown[] {
  if (!Array.isArray(value)) refuse(where, 'a list', value);
  return value;
}

function textOf(value: unknown, where: string): string {
  if (typeof value !== 'string') refuse(where, 'a text', value);
  return value;
}

/** A number that is one: JSON has no other, but a script that divides by zero does. */
function numberOf(value: unknown, where: string, wanted = 'a number'): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) refuse(where, wanted, value);
  return value;
}

function within(
  value: unknown,
  where: string,
  low: number,
  high: number,
  wanted = `from ${low} to ${high}`,
): number {
  const number = numberOf(value, where);
  if (number < low || number > high) refuse(where, wanted, number);
  return number;
}

function refuse(where: string, wanted: string, found: unknown): never {
  throw new Error(`Not a sheet: ${where} has to be ${wanted}, and is ${shown(found)}.`);
}

function shown(value: unknown): string {
  if (value === undefined) return 'missing';
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return 'a list';
  return typeof value === 'object' && value !== null ? 'an object' : String(value);
}
