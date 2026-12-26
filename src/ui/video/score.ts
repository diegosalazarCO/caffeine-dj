// The score of a film: what each part of a song of our own plays, as lines that the eye can follow. Time runs along a
// line and its height is the pitch. At a note the line lies flat, and from one note to the next it glides in an S. This
// file only says where a line is at a time and how much of a note is there. `drawing.ts` makes cables of it.
import { asShare, partWay, smoothStep } from '../../core/lib/share.ts';
import { quantile } from '../../core/lib/stats.ts';
import type { Note, Part, Role } from '../../core/sheet/sheet.ts';
import type { Strands } from '../../core/sheet/strands.ts';

/** A part that plays several notes at once has a line for each, and never more than so many. */
export const MOST_LINES = 4;
/** A line that rests for longer than so many bars ends there, and begins again before its next note. */
const RESTS_BARS = 1;
/** A line is there for so long before the first note of a run and after its last one, as a fine thread, in seconds. */
export const THREAD_S = 0.45;
/** Notes that begin within this time of each other are struck together, in seconds. */
const TOGETHER_S = 0.03;
/**
 * A note swells over the first of these times and closes over the second, in seconds, but never over more than a third
 * of its length: a hit is a bead with round ends, and a held note a long bulge.
 */
const [SWELLS_S, CLOSES_S, ENDS_SHARE] = [0.03, 0.05, 0.33];
/** A glide takes this share of the time in which a note closes, and of that in which the next one swells. */
const GLIDES_IN = 0.3;
/** The lowest and the highest twentieth of all notes may lie outside the picture's range, and it has so much air, in semitones. */
const [STRAY_SHARE, AIR] = [0.05, 2];

/** A note on a line. */
export interface Played {
  readonly atS: number;
  readonly endS: number;
  /** None for a drum. */
  readonly midi: number | null;
  readonly strength: number;
  /** The strand of the figure on which it sounds. */
  readonly strand: number;
}

export interface Line {
  readonly part: Part;
  readonly role: Role;
  /**
   * The strand of the figure on which it sounds for the longest. Its notes lie on several, by their pitch, and a line
   * that went into the body at another cable for each note would whip about. So it goes in at this one.
   */
  readonly strand: number;
  /** Which line of its part it is, from 0. The others branch off the first where they begin, and go back to it. */
  readonly nth: number;
  /** In the order of time. None begins before the one before it has ended. */
  readonly notes: readonly Played[];
}

/** What a line is at one moment. */
export interface Moment {
  /** How much of the line is there, from 0 to 1: nothing where it rests for long, and a thread that grows before a run. */
  there: number;
  /** How much of a note is there, from 0 in a glide to 1 in the middle of a note. */
  body: number;
  /** Where it is, as a pitch. For a drum, 0. */
  midi: number;
  strength: number;
}
export const newMoment = (): Moment => ({ there: 0, body: 0, midi: 0, strength: 0 });

/** Of the notes that a part strikes together, which go on which of its lines: each on the nearest, and no two lines cross. */
function match(pitches: readonly number[], lines: readonly number[]): number[] {
  // Both are in order, and the shorter list goes into the longer one in order too.
  const [few, many] = pitches.length <= lines.length ? [pitches, lines] : [lines, pitches];
  let best: number[] = [];
  let least = Infinity;
  const choose = (from: number, chosen: number[], cost: number) => {
    if (cost >= least) return;
    if (chosen.length === few.length) {
      [best, least] = [chosen, cost];
      return;
    }
    const left = few.length - chosen.length;
    for (let i = from; i <= many.length - left; i++) {
      const far = Math.abs(many[i]! - few[chosen.length]!);
      choose(i + 1, [...chosen, i], cost + (Number.isNaN(far) ? 0 : far));
    }
  };
  choose(0, [], 0);
  // For each pitch its line, or -1 where there are more pitches than lines.
  if (few === pitches) return best;
  return pitches.map((_, i) => best.indexOf(i));
}

/** The lines of all parts, in the order of the sheet. */
export function linesOf(strands: Strands): Line[] {
  const { sheet } = strands;
  return sheet.parts.flatMap((part) => {
    const most =
      part.role === 'kick' || part.role === 'drum' || part.role === 'cymbal' ? 1 : MOST_LINES;
    const notes = [...part.notes].sort((a, b) => a.atS - b.atS || (a.midi ?? 0) - (b.midi ?? 0));
    const lines: Played[][] = [];
    for (let from = 0, to = 0; from < notes.length; from = to) {
      while (to < notes.length && notes[to]!.atS - notes[from]!.atS <= TOGETHER_S) to++;
      placeChord(notes.slice(from, to), lines, most, (note) => strands.strandOf(part, note));
    }
    return lines.map((played, nth) => {
      const sounds = new Map<number, number>();
      for (const { strand, atS, endS } of played)
        sounds.set(strand, (sounds.get(strand) ?? 0) + endS - atS);
      const strand = [...sounds].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
      return { part, role: part.role, strand, nth, notes: played };
    });
  });
}

/** Puts notes that are struck together on the lines of their part, lowest first. */
function placeChord(
  chord: readonly Note[],
  lines: Played[][],
  most: number,
  strandOf: (note: Note) => number,
): void {
  const atS = chord[0]!.atS;
  // A line is free when its last note is over, or nearly: one voice often holds a note into the next.
  const isFree = (line: readonly Played[]) => {
    const last = line.at(-1)!;
    return last.endS - atS <= Math.max(TOGETHER_S, 0.5 * (last.endS - last.atS));
  };
  // With one line there is nothing to choose: a hit over a hit is one hit.
  const struck = most === 1 ? chord.slice(0, 1) : chord.slice(0, most);
  const free = lines.flatMap((line, i) => (isFree(line) ? [i] : []));
  while (free.length < struck.length && lines.length < most) free.push(lines.push([]) - 1);
  // The lines in the order of their height. A new one has none, and takes what the others leave.
  free.sort((a, b) => (lines[a]!.at(-1)?.midi ?? Infinity) - (lines[b]!.at(-1)?.midi ?? Infinity));
  const heights = free.map((i) => lines[i]!.at(-1)?.midi ?? Number.NaN);
  const places = match(
    struck.map((note) => note.midi ?? 0),
    heights,
  );
  struck.forEach((note, i) => {
    // More notes than lines: the others are held, and this one is left out.
    if (places[i] === undefined || places[i]! < 0) return;
    const line = lines[free[places[i]!]!]!;
    const last = line.at(-1);
    if (last && last.endS > note.atS) line[line.length - 1] = { ...last, endS: note.atS };
    const endS = note.atS + note.lengthS;
    line.push({
      atS: note.atS,
      endS,
      midi: note.midi,
      strength: note.strength,
      strand: strandOf(note),
    });
  });
}

/** The pitches between which nearly all notes of the song lie, with some air, lowest and highest. */
export function rangeOf(lines: readonly Line[]): { readonly low: number; readonly high: number } {
  const pitches = lines.flatMap(({ notes }) =>
    notes.flatMap(({ midi }) => (midi === null ? [] : [midi])),
  );
  if (!pitches.length) return { low: 48, high: 72 };
  const [low, high] = [quantile(pitches, STRAY_SHARE), quantile(pitches, 1 - STRAY_SHARE)];
  return { low: low - AIR, high: Math.max(high, low + 1) + AIR };
}

/** Reads one line at any time. Fast when the times it is asked for follow each other. */
export class Reading {
  readonly line: Line;
  private readonly notes: readonly Played[];
  private readonly restsS: number;
  /** The line of the same part that this one branches off, if any. */
  private readonly trunk: Reading | null;
  private readonly aside = newMoment();
  /** The last note that began before the time that was asked for last. */
  private last = -1;

  constructor(line: Line, barS: number, trunk: Reading | null = null) {
    this.line = line;
    this.notes = line.notes;
    this.restsS = RESTS_BARS * barS;
    this.trunk = trunk;
  }

  /** True if anything of the line is there between two times. */
  isThere(fromS: number, toS: number): boolean {
    this.find(toS + THREAD_S);
    const before = this.notes[this.last];
    if (before && before.endS + THREAD_S >= fromS) return true;
    const after = this.notes[this.last + 1];
    if (!after) return false;
    // Before a run, or on the glide from one note to the next.
    return after.atS - THREAD_S <= toS || (!!before && after.atS - before.endS <= this.restsS);
  }

  at(timeS: number, into: Moment): void {
    this.find(timeS);
    const { notes } = this;
    const before = notes[this.last];
    const after = notes[this.last + 1];
    into.there = into.body = 0;
    if (before && timeS < before.endS) {
      const [swellsS, closesS] = endsOf(before);
      into.body =
        smoothStep(before.atS, before.atS + swellsS, timeS) *
        (1 - smoothStep(before.endS - closesS, before.endS, timeS));
    }
    const joined = before && after && after.atS - before.endS <= this.restsS;
    if (before && (joined || timeS <= before.endS + THREAD_S)) {
      into.there = 1;
      into.midi = before.midi ?? 0;
      into.strength = before.strength;
      if (joined) {
        // The glide begins while the one note closes and ends while the next swells.
        const fromS = before.endS - GLIDES_IN * endsOf(before)[1];
        const toS = after.atS + GLIDES_IN * endsOf(after)[0];
        const onward = smoothStep(fromS, toS, timeS);
        into.midi = partWay(into.midi, after.midi ?? 0, onward);
        into.strength = partWay(before.strength, after.strength, onward);
      } else if (timeS > before.endS) {
        // The end of a run: a thread that goes back to the line it came from, and is gone.
        const gone = (timeS - before.endS) / THREAD_S;
        into.there = 1 - smoothStep(0.5, 1, gone);
        into.midi = this.offTrunk(timeS, into.midi, smoothStep(0, 1, gone), before.endS);
      }
      return;
    }
    if (after && timeS >= after.atS - THREAD_S) {
      // The beginning of a run.
      const come = 1 - (after.atS - timeS) / THREAD_S;
      into.there = smoothStep(0, 0.5, come);
      into.strength = after.strength;
      into.midi = this.offTrunk(
        timeS,
        after.midi ?? 0,
        1 - smoothStep(0, 1, come),
        after.atS - THREAD_S,
      );
      return;
    }
    // Nothing is there. It still has a place: where its last thread ended or its next one begins, whichever is
    // nearer, so that a cable drawn through these moments does not come from anywhere else.
    into.strength = 0;
    const sinceS = before ? timeS - before.endS - THREAD_S : Infinity;
    const untilS = after ? after.atS - THREAD_S - timeS : Infinity;
    if (after && untilS <= sinceS) {
      const beginsS = after.atS - THREAD_S;
      into.midi = this.offTrunk(beginsS, after.midi ?? 0, 1, beginsS);
    } else if (before) {
      into.midi = this.offTrunk(before.endS + THREAD_S, before.midi ?? 0, 1, before.endS);
    } else into.midi = 0;
  }

  /**
   * A pitch on the way to where the trunk is at this time, by a share. Its own, unless the trunk is there for as long
   * as the thread is, which begins at `fromS`: two lines that begin together have nothing to branch off.
   */
  private offTrunk(timeS: number, midi: number, share: number, fromS: number): number {
    const { trunk, aside } = this;
    if (!trunk) return midi;
    for (const atS of [fromS, fromS + THREAD_S]) {
      trunk.at(atS, aside);
      if (aside.there < 1) return midi;
    }
    trunk.at(timeS, aside);
    return partWay(midi, aside.midi, share);
  }

  private find(timeS: number): void {
    const { notes } = this;
    if (this.last >= 0 && notes[this.last]!.atS > timeS) {
      // Asked for an earlier time: look for it among all notes.
      let [low, high] = [-1, this.last];
      while (high - low > 1) {
        const middle = (low + high) >> 1;
        if (notes[middle]!.atS <= timeS) low = middle;
        else high = middle;
      }
      this.last = low;
    }
    while (this.last + 1 < notes.length && notes[this.last + 1]!.atS <= timeS) this.last++;
  }
}

function endsOf({ atS, endS }: Played): readonly [swellsS: number, closesS: number] {
  const most = ENDS_SHARE * (endS - atS);
  return [Math.min(SWELLS_S, most), Math.min(CLOSES_S, most)];
}

/** A reader for each line. A line of a part that is not its first branches off that one. */
export function readingsOf(lines: readonly Line[], barS: number): Reading[] {
  const trunks = new Map<Part, Reading>();
  return lines.map((line) => {
    const reading = new Reading(line, barS, line.nth ? (trunks.get(line.part) ?? null) : null);
    if (!line.nth) trunks.set(line.part, new Reading(line, barS));
    return reading;
  });
}

/** Where a pitch is in a range, from 0 at its lowest to 1. One that strays lies at the edge. */
export const heightOf = (midi: number, { low, high }: ReturnType<typeof rangeOf>): number =>
  asShare((midi - low) / (high - low));
