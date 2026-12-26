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
 * Checks plain data, as it comes out of a JSON file, and says what is wrong with it.
 *
 * A sheet is written by a script, so a fault in it is a fault of that script, and mending it here would
 * hide it. Only a strength is brought into its range, because a loud note is still a note. Points and
 * chords out of the order of time are refused and not sorted, for the same reason: two passages that
 * were joined the wrong way round would otherwise draw a curve that nobody wrote. A note that lies
 * outside the song is no fault: a last note may ring on after the file ends, and it is simply not drawn.
 * Fields that a sheet does not have are left out of the answer.
 */
export function asSheet(value: unknown): Sheet {
  const sheet = fieldsOf(value, 'the sheet');
  return {
    title: textOf(sheet.title, 'title'),
    bpm: aboveZero(sheet.bpm, 'bpm'),
    beatsPerBar: aboveZero(sheet.beatsPerBar, 'beatsPerBar'),
    firstBeatS: numberOf(sheet.firstBeatS, 'firstBeatS'),
    lengthS: lengthOf(sheet.lengthS, 'lengthS'),
    parts: listOf(sheet.parts, 'parts').map((part, i) => partOf(part, `parts[${i}]`)),
    fullness: pointsOf(sheet.fullness, 'fullness'),
    tension: pointsOf(sheet.tension, 'tension'),
    chords: inOrder(
      listOf(sheet.chords, 'chords').map((chord, i) => chordOf(chord, `chords[${i}]`)),
      ({ atS }) => atS,
      'chords',
    ),
  };
}

function lengthOf(value: unknown, where: string): number {
  const lengthS = notNegative(value, where);
  if (lengthS > LONGEST_S) refuse(where, `${LONGEST_S} or less, an hour`, lengthS);
  return lengthS;
}

function partOf(value: unknown, where: string): Part {
  const part = fieldsOf(value, where);
  if (!ROLES.some((role) => role === part.role))
    refuse(`${where}.role`, `one of ${ROLES.join(', ')}`, part.role);
  return {
    name: textOf(part.name, `${where}.name`),
    role: part.role as Role,
    notes: listOf(part.notes, `${where}.notes`).map((note, i) =>
      noteOf(note, `${where}.notes[${i}]`),
    ),
  };
}

function noteOf(value: unknown, where: string): Note {
  const note = fieldsOf(value, where);
  return {
    atS: numberOf(note.atS, `${where}.atS`),
    lengthS: notNegative(note.lengthS, `${where}.lengthS`),
    midi: note.midi === null ? null : numberOf(note.midi, `${where}.midi`, 'a number or null'),
    strength: asShare(numberOf(note.strength, `${where}.strength`)),
  };
}

function chordOf(value: unknown, where: string): Chord {
  const chord = fieldsOf(value, where);
  return {
    atS: numberOf(chord.atS, `${where}.atS`),
    notes: listOf(chord.notes, `${where}.notes`).map((note, i) =>
      numberOf(note, `${where}.notes[${i}]`),
    ),
  };
}

function pointsOf(value: unknown, where: string): Points {
  const points = listOf(value, where).map((point, i) => {
    const at = `${where}[${i}]`;
    if (!Array.isArray(point) || point.length !== 2)
      refuse(at, 'a pair of a time and a share', point);
    const share = numberOf(point[1], `${at}[1]`);
    if (share < 0 || share > 1) refuse(`${at}[1]`, 'a share from 0 to 1', share);
    return [numberOf(point[0], `${at}[0]`), share] as const;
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

function aboveZero(value: unknown, where: string): number {
  const number = numberOf(value, where);
  if (number <= 0) refuse(where, 'above 0', number);
  return number;
}

function notNegative(value: unknown, where: string): number {
  const number = numberOf(value, where);
  if (number < 0) refuse(where, '0 or more', number);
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
