// How strong each of twelve strands is at any time of a sheet. The figure has twelve voices, from the kick
// (0) to the cymbals (11), and each of its cables listens to one. For a song of our own the picture gets
// these strands in place of what the figure hears, so every note is seen on its cable.
import { indexOfValue, valueAtIndex } from '../lib/series.ts';
import { asShare, partWay } from '../lib/share.ts';
import { quantile } from '../lib/stats.ts';
import type { Chord, Note, Part, Points, Role, Sheet } from './sheet.ts';

/** As many as the figure has voices. */
export const STRAND_COUNT = 12;

/**
 * The strands of each role, first and last. They follow the figure's voices, which are bands of sound from
 * low to high, so that a picture made of notes reads like one made of sound: low on the thick cables, high
 * on the fine ones. Neighbours share strands where their sounds share a band: a high chord and a low tune.
 */
export const ROLE_STRANDS: Readonly<
  Record<Role, { readonly first: number; readonly last: number }>
> = {
  kick: { first: 0, last: 0 },
  bass: { first: 1, last: 2 },
  chords: { first: 2, last: 5 },
  tune: { first: 4, last: 7 },
  voice: { first: 5, last: 8 },
  drum: { first: 8, last: 9 },
  cymbal: { first: 10, last: 11 },
};

/** A note is at its full strength so long after it began. Shorter than a picture at 60 a second, so a hit is there at once. */
export const RISE_S = 0.02;
/** A held note sinks to this share of its strength, so that its head stands out from its body and two notes in a row are two. */
export const HELD_SHARE = 0.8;
/** It takes so long to sink there, so the head is the bright front of a held note and not all of it, however fast a sound runs down a limb. */
export const SINK_S = 0.2;
/** A note is gone so long after its end. Slower than it came, as a string rings out, and its end does not flicker. */
export const FALL_S = 0.08;
/** A shorter note counts as this long: a hit of a few milliseconds would pass between two pictures. */
export const SHORTEST_S = 0.06;
/**
 * Where a strand is sounding as a note begins on it, its level sinks to this share of what it was, and the
 * new head rises out of that. Without it a sub in sixteenths is one long cable with a ripple, and nobody
 * sees that it is struck. A sixth of the body is dark beside it on a cable that glows by its level. It is
 * not 0, because the sound under a new stroke has not stopped: a pad that is struck over stays lit.
 */
export const NOTCH_SHARE = 0.15;
/**
 * The sinking takes so long before the beginning. With the rise after it the gap is 0.05 s wide, three
 * pictures at 60 a second, whatever length of a limb that is in a picture. Sixteenths at 122.5 BPM are
 * 0.122 s apart, so two fifths of each is gap and the rest is stroke, and a run of them is a row of beads.
 * Notes half as long, 0.061 s apart, still have a head and a gap each.
 */
export const NOTCH_S = 0.03;
/**
 * The share of a role's notes that may lie below the range of pitches that is spread over its strands, and
 * the share above it. One octave leap in a tune would otherwise press all its other notes onto two strands.
 */
export const STRAY_SHARE = 0.05;

/**
 * The levels are worked out once, at this many moments a second, and read from there: the figure asks
 * several thousand times for each picture. A step is 5 ms, a quarter of the fastest change. A song of
 * 6 minutes takes 12 rows of 72,000 numbers, 3.5 MB.
 *
 * The beginning and the end of a note are taken to the nearest step, 2.5 ms away at most, which is less
 * than a sixth of a picture. Then every corner of its shape lies on a step, and reading between two
 * steps gives the shape exactly, with the whole strength at its head.
 */
const STEPS_PER_S = 200;
const RISE_STEPS = Math.round(RISE_S * STEPS_PER_S);
const SINK_STEPS = Math.round(SINK_S * STEPS_PER_S);
const FALL_STEPS = Math.round(FALL_S * STEPS_PER_S);
const SHORTEST_STEPS = Math.round(SHORTEST_S * STEPS_PER_S);
const NOTCH_STEPS = Math.round(NOTCH_S * STEPS_PER_S);
/**
 * Beginnings that are closer than a gap is wide are one stroke: a flam, a strummed chord, two parts on
 * one note. The notch of the second would cut into a head that is not up yet, and the strand would flicker.
 */
const STROKE_STEPS = NOTCH_STEPS + RISE_STEPS;

/** A note on the steps of the table. */
interface Stroke {
  readonly first: number;
  /** From its beginning to its end. */
  readonly held: number;
  readonly strength: number;
}

/** A curve as two lists, which is how `series.ts` reads one. */
interface Curve {
  readonly timesS: readonly number[];
  readonly shares: readonly number[];
}

export class Strands {
  readonly sheet: Sheet;
  /** For each strand its level at every step. Two steps more than the song has, so that one always follows. */
  private readonly levels: readonly Float32Array[];
  /** The range of notes of each role that plays any, which is spread over its strands. */
  private readonly pitches: ReadonlyMap<Role, { readonly low: number; readonly high: number }>;
  /** For each part, how many parts of its role stand before it in the sheet. */
  private readonly turns: ReadonlyMap<Part, number>;
  private readonly fullness: Curve;
  private readonly tension: Curve;

  /** Takes a sheet as `asSheet` leaves it: points and chords in the order of time. */
  constructor(sheet: Sheet) {
    this.sheet = sheet;
    this.pitches = pitchesOf(sheet);
    this.turns = turnsOf(sheet);
    this.fullness = curveOf(sheet.fullness);
    this.tension = curveOf(sheet.tension);
    const steps = Math.ceil(sheet.lengthS * STEPS_PER_S) + 2;
    this.levels = Array.from({ length: STRAND_COUNT }, () => new Float32Array(steps));
    const strokes: Stroke[][] = this.levels.map(() => []);
    for (const part of sheet.parts) {
      for (const note of part.notes)
        if (note.strength > 0) strokes[this.strandOf(part, note)]!.push(strokeOf(note));
    }
    strokes.forEach((ofStrand, strand) => drawAll(ofStrand, this.levels[strand]!));
  }

  /** How strong a strand is at a time, from 0 to 1. 0 outside the song. */
  levelAt(strand: number, timeS: number): number {
    const levels = this.levels[strand];
    if (!levels || !(timeS >= 0 && timeS <= this.sheet.lengthS)) return 0;
    const step = timeS * STEPS_PER_S;
    const before = Math.floor(step);
    const from = levels[before]!;
    return from + (levels[before + 1]! - from) * (step - before);
  }

  /** How much sounds. 1 for a sheet that does not say, so that its notes are seen as they are. */
  fullnessAt(timeS: number): number {
    return shareAt(this.fullness, timeS, 1);
  }

  /** How much one waits for something. 0 for a sheet that does not say. */
  tensionAt(timeS: number): number {
    return shareAt(this.tension, timeS, 0);
  }

  /** In beats from the first one. May be negative. */
  beatAt(timeS: number): number {
    return ((timeS - this.sheet.firstBeatS) * this.sheet.bpm) / 60;
  }

  /** The last chord that began at or before this time. */
  chordAt(timeS: number): Chord | null {
    const { chords } = this.sheet;
    // The first chord that begins later, by halving: a song has a few hundred.
    let [from, to] = [0, chords.length];
    while (from < to) {
      const middle = (from + to) >> 1;
      if (chords[middle]!.atS <= timeS) from = middle + 1;
      else to = middle;
    }
    return chords[from - 1] ?? null;
  }

  /**
   * The strand a note lies on. With a pitch, by where it is in the range of notes of its role in the whole
   * sheet (`pitchesOf`), so that the same note is on the same strand in whichever part plays it. A note
   * outside that range lies on the outer strand. Without a pitch, by its part: the parts of a role take
   * its strands in turn, a snare beside the toms. A part that is not of this sheet counts as the first of
   * its role.
   */
  strandOf(part: Part, note: Note): number {
    const { first, last } = ROLE_STRANDS[part.role];
    if (note.midi === null) return first + ((this.turns.get(part) ?? 0) % (last - first + 1));
    const range = this.pitches.get(part.role);
    if (!range || range.high === range.low) return first;
    const height = asShare((note.midi - range.low) / (range.high - range.low));
    return first + Math.round(height * (last - first));
  }
}

const strokeOf = (note: Note): Stroke => {
  const first = Math.round(note.atS * STEPS_PER_S);
  const end = Math.round((note.atS + note.lengthS) * STEPS_PER_S);
  return { first, held: Math.max(SHORTEST_STEPS, end - first), strength: note.strength };
};

/**
 * Writes the notes of one strand into its levels, in the order in which they begin. Each beginning first
 * cuts a notch into what sounds there already, so that it is seen as a stroke, unless it belongs to the
 * stroke before it.
 */
function drawAll(strokes: readonly Stroke[], levels: Float32Array): void {
  let lastHead = -Infinity;
  for (const stroke of strokes.toSorted((a, b) => a.first - b.first)) {
    if (stroke.first - lastHead >= STROKE_STEPS) {
      notch(stroke.first, levels);
      lastHead = stroke.first;
    }
    draw(stroke, levels);
  }
}

/**
 * Lets all that is written sink to `NOTCH_SHARE` at this step and come back while the new head rises.
 * After the head the notes from before are as they were, so a pad is still there after a strike over it.
 */
function notch(at: number, levels: Float32Array): void {
  const from = Math.max(at - NOTCH_STEPS + 1, 0);
  const to = Math.min(at + RISE_STEPS - 1, levels.length - 1);
  for (let step = from; step <= to; step++) {
    const back = step <= at ? (at - step) / NOTCH_STEPS : (step - at) / RISE_STEPS;
    levels[step] = levels[step]! * partWay(NOTCH_SHARE, 1, back);
  }
}

/**
 * Adds a note to the levels of its strand. Where notes lie on each other the strongest counts, as the
 * louder of two sounds in one band covers the other.
 */
function draw({ first, held, strength }: Stroke, levels: Float32Array): void {
  const end = Math.min(first + held + FALL_STEPS, levels.length - 1);
  for (let step = Math.max(first, 0); step <= end; step++) {
    const level = strength * shapeAt(step - first, held);
    if (level > levels[step]!) levels[step] = level;
  }
}

/** A note of strength 1 that is held for `held` steps, so many steps after it began. */
function shapeAt(steps: number, held: number): number {
  if (steps <= RISE_STEPS) return steps / RISE_STEPS;
  const sunk = (after: number): number =>
    partWay(1, HELD_SHARE, asShare((after - RISE_STEPS) / SINK_STEPS));
  if (steps <= held) return sunk(steps);
  return sunk(held) * Math.max(0, 1 - (steps - held) / FALL_STEPS);
}

/**
 * For each role the range of notes that is spread over its strands: all of them but the lowest and the
 * highest twentieth, counted over every part of the role. A role of fewer than 20 notes has no twentieth,
 * and its range is all it plays. Where nearly all notes are one and the same, the range is all it plays
 * too, or a bass that leaves its root twice in a song would show no second strand.
 */
function pitchesOf(sheet: Sheet): Map<Role, { low: number; high: number }> {
  const played = new Map<Role, number[]>();
  for (const part of sheet.parts) {
    for (const { midi } of part.notes) {
      if (midi === null) continue;
      const ofRole = played.get(part.role);
      if (ofRole) ofRole.push(midi);
      else played.set(part.role, [midi]);
    }
  }
  const pitches = new Map<Role, { low: number; high: number }>();
  for (const [role, notes] of played) {
    const [low, high] = [quantile(notes, STRAY_SHARE), quantile(notes, 1 - STRAY_SHARE)];
    pitches.set(
      role,
      low < high ? { low, high } : { low: quantile(notes, 0), high: quantile(notes, 1) },
    );
  }
  return pitches;
}

function turnsOf(sheet: Sheet): Map<Part, number> {
  const before = new Map<Role, number>();
  const turns = new Map<Part, number>();
  for (const part of sheet.parts) {
    const turn = before.get(part.role) ?? 0;
    turns.set(part, turn);
    before.set(part.role, turn + 1);
  }
  return turns;
}

const curveOf = (points: Points): Curve => ({
  timesS: points.map(([atS]) => atS),
  shares: points.map(([, share]) => share),
});

/** Straight from point to point, the first share before the first and the last after the last. */
const shareAt = (curve: Curve, timeS: number, otherwise: number): number =>
  curve.shares.length ? valueAtIndex(curve.shares, indexOfValue(curve.timesS, timeS)) : otherwise;
