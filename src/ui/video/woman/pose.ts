// How she holds herself at a time of the song: she breathes in before she sings, her mouth opens with her voice, her head
// nods to the kick and lifts on a long note, and nothing of her is ever quite still. All of it comes from the time alone,
// so any picture can be painted first, and several pages can share the work of a film.
import { asShare, partWay, smoothStep } from '../../../core/lib/share.ts';
import type { Points, Sheet } from '../../../core/sheet/sheet.ts';
import type { Song } from './song.ts';

export interface Pose {
  /** Degrees by which all of her leans about her hips, and her head about her neck. Clockwise, which lifts her face. */
  readonly lean: number;
  readonly nod: number;
  /** How much faster her head turns than her hair can follow, in degrees. */
  readonly lag: number;
  /** From 0 to 1: the push of a kick in her chest, the air in her lungs, her open mouth and her raised brow. */
  readonly kick: number;
  readonly breath: number;
  readonly mouth: number;
  readonly brow: number;
  /** How much her loose cables drift, and how far the room has sunk with her note, from 0 to 1. */
  readonly ease: number;
  readonly sunk: number;
}

/** A push of the kick is at its height after the first of these times, and has gone back by two thirds after the second. */
const [PUSHES_S, GIVES_S] = [0.045, 0.2];
/** Her head answers a kick as a weight on a spring: it swings so often in a second, and is still after this time. */
const [SPRINGS, SETTLES_S] = [1.5, 0.32];
/** A passage changes how she holds herself over so many seconds. */
const EVENS_S = 5;
/** She takes this long to breathe in before a line, and a pause of so long makes a new line. */
const [BREATHES_IN_S, PAUSE_S] = [0.95, 0.75];
/** A breath of somebody who does not sing, in seconds, how much of it goes in, and how deep it is. */
const [CALM_S, GOES_IN, DEPTH] = [4.4, 0.42, 0.62];
const EMPTY = 0.08;

export class Posing {
  private readonly sheet: Sheet;
  private readonly song: Song;
  private readonly room: Points;
  private readonly kicks: readonly { readonly atS: number; readonly strength: number }[];
  private readonly lungs: Points;

  /** `room` is how far the whole room has moved from its first pitch, in semitones. */
  constructor(sheet: Sheet, song: Song, room: Points) {
    this.sheet = sheet;
    this.song = song;
    this.room = room;
    this.kicks = sheet.parts.filter(({ role }) => role === 'kick').flatMap(({ notes }) => notes);
    this.lungs = lungsOf(sheet);
  }

  at(timeS: number): Pose {
    const { song } = this;
    let kick = 0;
    for (const { atS, strength } of this.kicks) {
      const ago = timeS - atS;
      if (ago < 0 || ago > 6 * GIVES_S) continue;
      kick = Math.max(kick, strength * smoothStep(0, PUSHES_S, ago) * Math.exp(-ago / GIVES_S));
    }
    const sings = mean((s) => song.level('voice', s), timeS, 0.035);
    return {
      ...{ lean: this.lean(timeS), nod: this.nod(timeS), kick },
      lag: this.nod(timeS - 0.28) + this.lean(timeS - 0.28) - this.nod(timeS) - this.lean(timeS),
      breath: along(this.lungs, timeS),
      mouth: Math.min(1, 1.25 * Math.max(0, sings - 0.08)),
      brow: mean(
        (s) => song.level('voice', s) * (0.45 + 0.55 * song.height('voice', s)),
        timeS,
        0.25,
      ),
      ease: this.fullness(timeS),
      sunk: Math.max(0, -along(this.room, timeS)),
    };
  }

  /** How full the song is around a time, evened out, so that nothing jumps where a wall begins. */
  private fullness(timeS: number): number {
    return mean((s) => along(this.sheet.fullness, s, 0.5), timeS, EVENS_S / 2);
  }

  /** She sways over two bars, and never twice in the same way. */
  private lean(timeS: number): number {
    const bars = this.bars(timeS);
    return 0.42 * wave(bars / 2) + 0.22 * wave(bars / 3.3 + 0.3) + 0.12 * wave(bars / 0.9 + 0.6);
  }

  private nod(timeS: number): number {
    const bars = this.bars(timeS);
    let blow = 0;
    for (const { atS, strength } of this.kicks) {
      const ago = timeS - atS;
      if (ago < 0 || ago > 6 * SETTLES_S) continue;
      blow += strength * Math.exp(-ago / SETTLES_S) * wave(SPRINGS * ago);
    }
    const sings = mean((s) => this.song.level('voice', s), timeS - 0.15, 0.7);
    const sunk = Math.max(0, -along(this.room, timeS));
    return (
      0.75 * wave(bars / 1.5 + 0.2) +
      0.35 * wave(bars / 2.6) +
      1.9 * sings -
      0.75 * blow -
      1.1 * sunk
    );
  }

  private bars(timeS: number): number {
    const { sheet } = this;
    return ((timeS - sheet.firstBeatS) * sheet.bpm) / 60 / sheet.beatsPerBar;
  }
}

const wave = (turns: number) => Math.sin(2 * Math.PI * turns);

/** The mean of what `of` says from so long before a time to so long after it. */
function mean(of: (timeS: number) => number, timeS: number, aroundS: number): number {
  const steps = 16;
  let sum = 0;
  for (let i = 0; i < steps; i++) sum += of(timeS + aroundS * ((2 * i + 1) / steps - 1));
  return sum / steps;
}

/** Reads a curve that has no corners: from each of its points to the next it leaves and arrives softly. */
function along(points: Points, timeS: number, otherwise = 0): number {
  const next = points.findIndex(([atS]) => atS > timeS);
  if (next === 0 || !points.length) return points[0]?.[1] ?? otherwise;
  if (next < 0) return points.at(-1)![1];
  const [[fromS, from], [toS, to]] = [points[next - 1]!, points[next]!];
  return partWay(from, to, smoothStep(fromS, toS, timeS));
}

/** The air in her lungs over the song. She fills them before each line, sings them empty, and breathes calmly between. */
function lungsOf(sheet: Sheet): Points {
  const notes = sheet.parts
    .filter(({ role }) => role === 'voice')
    .flatMap((part) => part.notes)
    .sort((a, b) => a.atS - b.atS);
  const lines: { fromS: number; toS: number }[] = [];
  for (const { atS, lengthS } of notes) {
    const line = lines.at(-1);
    if (line && atS - line.toS < PAUSE_S) line.toS = Math.max(line.toS, atS + lengthS);
    else lines.push({ fromS: atS, toS: atS + lengthS });
  }
  const points: [number, number][] = [[0, EMPTY]];
  const calmUntil = (toS: number) => {
    const fromS = points.at(-1)![0];
    const breaths = Math.floor((toS - fromS) / CALM_S);
    const each = (toS - fromS) / Math.max(1, breaths);
    for (let i = 0; i < breaths; i++)
      points.push([fromS + (i + GOES_IN) * each, DEPTH], [fromS + (i + 1) * each, EMPTY]);
  };
  for (const { fromS, toS } of lines) {
    const lastS = points.at(-1)![0];
    const inS = Math.max(lastS + 0.01, fromS - BREATHES_IN_S);
    calmUntil(inS);
    if (points.at(-1)![0] < inS) points.push([inS, EMPTY]);
    const full = asShare(0.7 + 0.1 * (toS - fromS));
    points.push([Math.max(inS + 0.01, fromS), full], [Math.max(inS + 0.02, toS), EMPTY]);
  }
  calmUntil(sheet.lengthS);
  return points;
}
