// The ways in which our own band goes through its pads, and which of them suits two songs. Eight slots of time and a pad for
// each column in each of them, as a player would light them on a launchpad.
import type { Genre } from './genre.ts';
import type { Tonic } from './key.ts';
import { drawnInTurn, freshness } from './lib/random.ts';
import { PADS, type Move } from './pads.ts';
import { ROUTINES, type Routine } from './plan.ts';

/** What the band has to know about each of the two songs. */
export interface BridgeEnd {
  readonly genre: Genre;
  /** As it is heard. */
  readonly bpm: number;
  /** From `barsWith`. */
  readonly bars: number;
  /** Null where nobody knows. */
  readonly key: Tonic | null;
  readonly isTriplet: boolean;
  /** From `isCalm` in style.ts. */
  readonly isCalm: boolean;
  /** The song has a moment that a build-up can lead to: `landingBar(analysis) !== undefined`. */
  readonly lands: boolean;
  /** How loud it is where it meets the band. */
  readonly lufs: number;
  /** Only for the live song: it already fades away in part A. */
  readonly fades: boolean;
}

/** What the choice of a routine depends on, apart from the songs. */
export interface BandHabits {
  readonly seed: number;
  /** The last two routines, the latest first. */
  readonly routines: readonly Routine[];
}

/** Whose pads they are: `a` of the live song's genre, `b` of the next one's. */
export type Side = 'a' | 'b';
/** One pad of a column, by its row in `PADS`. */
export interface Pad {
  readonly side: Side;
  readonly row: number;
}
/** How the live song leaves: it simply stops, throws its last beat into an echo, or is caught in a roll. */
export type Exit = 'cut' | 'throw' | 'roll';

/** What each column does in the eight slots. */
export interface Score {
  readonly drums: readonly (Pad | null)[];
  readonly hats: readonly (Pad | null)[];
  readonly bass: readonly (Pad | null)[];
  readonly chords: readonly (Pad | null)[];
  /** Who plays, in turns, bar by bar. Which hook and which row of percussion that is, is drawn for each bridge. */
  readonly lead: readonly (readonly Side[])[];
  readonly perc: readonly (readonly Side[])[];
  /** What may lead to the next genre, to the next song, and out of the live one. */
  readonly turns: readonly Move[];
  readonly landings: readonly Move[];
  readonly exits: readonly Exit[];
  /** The next song comes in thin and opens up. */
  readonly teases: boolean;
}

/** `a2` is row 2 of the live song's genre, `a/b` are two players in turns, and `.` is a rest. */
const slots = (text: string) => text.trim().split(/\s+/);
const pads = (text: string): readonly (Pad | null)[] =>
  slots(text).map((slot) =>
    slot === '.' ? null : { side: slot[0] as Side, row: Number(slot[1]) },
  );
const players = (text: string): readonly (readonly Side[])[] =>
  slots(text).map((slot) => (slot === '.' ? [] : (slot.split('/') as Side[])));

/**
 * A1 A2 over the live song, B1 B2 alone in its genre, C1 C2 alone in the next one, D1 D2 under the next song. In `lead` the
 * first letter also says whose tune it is, and the other player answers with the same tune. In A each routine has its own way
 * in, or nobody could tell one from another before the live song has gone.
 */
export const SCORES: Readonly<Record<Routine, Score>> = {
  /** One column after the other changes its genre. The new hats come before the turn, the old chords leave after it. */
  swap: {
    drums: pads('  .  a2 a2 a2 b2 b2 b2 b2'),
    hats: pads('   a1 a2 a2 b2 b2 b3 b2 b2'),
    bass: pads('   .  .  a2 a2 b2 b2 b2 b1'),
    chords: pads(' .  .  a1 a2 a2 b2 .  .'),
    lead: players('.  .  .  .  .  b  .  .'),
    perc: players('.  a  a  a  b  b  b  b'),
    turns: ['fill', 'stop', 'stutter', 'break'],
    landings: ['fill', 'roll', 'lift'],
    ...{ exits: ['throw', 'cut'], teases: true },
  },
  /**
   * Hands and hats build up until the whole kit lands. Then kick and bass leave for half of B, and a roll leads into the turn.
   */
  climb: {
    drums: pads('  . .  a2 a1 b2 b2 b2 b2'),
    hats: pads('   . a3 a2 a2 b2 b3 b3 b3'),
    bass: pads('   . .  a2 .  b2 b3 b2 b2'),
    chords: pads(' . .  a1 a3 b3 b2 .  .'),
    lead: players('. .  .  a  a  b  .  .'),
    perc: players('a a  .  a  .  b  b  .'),
    turns: ['roll'],
    landings: ['roll', 'fill', 'lift'],
    ...{ exits: ['throw', 'roll'], teases: true },
  },
  /** Two instruments and one tune: a bar from one genre, a bar from the other. Their percussion begins the talk. */
  talk: {
    drums: pads('  . a2 a2 a2  b2  b2 b2 b2'),
    hats: pads('   . a2 a2 a1  b1  b2 b2 b2'),
    bass: pads('   . .  a1 a2  b2  b2 b2 b1'),
    chords: pads(' . .  .  a3  b3  b2 .  .'),
    lead: players('. .  a/b a/b a/b b .  .'),
    perc: players('a b  a   .   .   b b  b'),
    turns: ['fill', 'stop', 'break'],
    landings: ['fill', 'lift'],
    ...{ exits: ['throw'], teases: false },
  },
  /** Drums and percussion only. If a key is known, also a bass and a chord that leads into the turn. */
  circle: {
    drums: pads('  .   a1  a2 a3  b2  b2 b2 b2'),
    hats: pads('   .   .   a2 a2  b2  b3 b2 b2'),
    bass: pads('   .   .   a2 a1  b1  b2 b2 b1'),
    chords: pads(' .   .   .  .   .   .  .  .'),
    lead: players('.   .   .  .   .   .  .  .'),
    perc: players('a/b a/b a  a/b a/b b  b  b'),
    turns: ['break', 'fill', 'stop'],
    landings: ['fill', 'lift'],
    ...{ exits: ['cut', 'throw'], teases: false },
  },
  /** Cuts, stops and stutters, which hide a jump of the tempo. */
  chop: {
    drums: pads('  .  a2 a2 a3 b2 b2 b2 b2'),
    hats: pads('   a3 .  a3 a1 b1 b3 b2 b2'),
    bass: pads('   .  .  a2 a3 b2 b3 b2 b1'),
    chords: pads(' .  .  .  a1 a1 b2 .  .'),
    lead: players('.  .  .  .  .  b  .  .'),
    perc: players('.  .  a  .  b  b  .  b'),
    turns: ['stutter', 'stop'],
    landings: ['roll', 'fill', 'lift'],
    ...{ exits: ['roll', 'cut'], teases: true },
  },
  /** One instrument keeps an even pulse over the turn, and what was half a beat becomes a beat, or the other way round. */
  hinge: {
    drums: pads('  a1 a1 a2 a2 b2 b2 b2 b2'),
    hats: pads('   .  a1 a2 a2 b1 b3 b2 b2'),
    bass: pads('   .  .  a2 a2 b2 b2 b2 b1'),
    chords: pads(' .  .  a2 a1 b3 b2 .  .'),
    lead: players('.  .  .  .  .  b  .  .'),
    perc: players('.  .  a  a  .  b  b  b'),
    turns: ['pulse'],
    landings: ['fill', 'roll', 'lift'],
    ...{ exits: ['throw', 'cut'], teases: false },
  },
  /** Thin pads, held chords, and cymbals that swell. */
  hush: {
    drums: pads('  .  .  a1 a1 b1 b2 b1 b1'),
    hats: pads('   a1 a1 a2 a1 b1 b2 b1 b1'),
    bass: pads('   .  .  a1 a1 b1 b2 .  .'),
    chords: pads(' .  .  a3 a3 b3 b3 .  .'),
    lead: players('.  .  .  a  .  b  .  .'),
    perc: players('.  .  .  .  .  b  .  b'),
    turns: ['swell'],
    landings: ['swell'],
    ...{ exits: ['throw', 'cut'], teases: false },
  },
};

/** A tempo that has to move further than this is heard as a jump. */
const FAR = 0.08;
/** Where drums alone are music enough. */
const LATIN: readonly Genre[] = ['cumbia', 'urban'];

/** How many times as fast the second tempo is, to the nearest half or double. */
export const octaveBetween = (fromBpm: number, toBpm: number): number =>
  2 ** Math.round(Math.log2(toBpm / fromBpm));

/** How well each routine suits two songs. */
export function routineWeights(
  live: BridgeEnd,
  next: BridgeEnd,
): Readonly<Record<Routine, number>> {
  const ends = [live, next];
  const knownKeys = ends.filter(({ key }) => key).length;
  // Notes of ours need a key.
  const withKey = (weight: number) => (knownKeys ? weight : 0);
  if (ends.some(({ isCalm }) => isCalm))
    return {
      ...{ swap: 0, climb: 0, chop: 0, hinge: 0 },
      ...{ hush: withKey(4), talk: withKey(0.6), circle: knownKeys ? 0.2 : 1 },
    };
  const octave = octaveBetween(live.bpm, next.bpm);
  const canClimb = next.lands && PADS[live.genre].roll !== null;
  const isFar = Math.abs(next.bpm / octave / live.bpm - 1) > FAR;
  const isLatin = ends.some(({ genre }) => LATIN.includes(genre));
  return {
    swap: isFar || octave !== 1 ? 0 : withKey(1),
    climb: isFar || !canClimb ? 0 : withKey(1.2),
    talk: knownKeys === 2 ? 1 : withKey(0.7),
    circle: !knownKeys ? 1 : isLatin ? 0.8 : 0.35,
    // A stop hides the jump, but without a chord that rings on both of these are full of holes.
    chop: withKey(isFar ? 3 : 0.8),
    hinge: isFar || octave === 1 ? 0 : withKey(3),
    hush: 0,
  };
}

type OfEachSide<T> = Readonly<Record<Side, T>>;

/** Everything about a bridge that is left to chance, apart from how loosely the hands play. */
export interface Choice {
  readonly routine: Routine;
  readonly exit: Exit;
  readonly turn: Move;
  readonly landing: Move;
  /** Which of the two hooks, of the three rows of percussion and of the three progressions, for each genre. */
  readonly hook: OfEachSide<number>;
  readonly perc: OfEachSide<number>;
  readonly progression: OfEachSide<number>;
}

/** Too much for a gentle song. */
const WILD: readonly Move[] = ['stutter', 'roll'];
/** A move for the turn that a genre says nothing about. */
const UNUSUAL = 0.5;

/** Draws a routine and what it leaves open. All of it is drawn even when the routine is given. */
export function choose(
  live: BridgeEnd,
  next: BridgeEnd,
  { routines }: BandHabits,
  random: () => number,
  wanted?: Routine,
): Choice {
  const draw = <T>(options: readonly T[], weightOf: (option: T) => number = () => 1) =>
    drawnInTurn(options, weightOf, random)[0]!;
  const weights = routineWeights(live, next);
  // Never the last one again, unless it is the only one that fits.
  const fresh = (each: Routine) => weights[each] * freshness(each, routines);
  const drawn = draw(ROUTINES, ROUTINES.some(fresh) ? fresh : (each) => weights[each]);
  const routine = wanted ?? drawn;

  const isCalm = live.isCalm || next.isCalm;
  const hasKey = live.key !== null || next.key !== null;
  const suits = (move: Move, weight: number) => (isCalm && WILD.includes(move) ? 0 : weight);
  const score = SCORES[routine];
  const [from, to] = [PADS[live.genre], PADS[next.genre]];

  const canLeave: Readonly<Record<Exit, boolean>> = {
    cut: true,
    // No echo in a key that nobody knows may ring under notes of ours.
    throw: !live.fades && (live.key !== null || next.key === null),
    roll: !live.fades && !isCalm,
  };
  const exits = score.exits.filter((each) => canLeave[each]);
  const exit = draw(exits.length ? exits : (['cut'] as const));
  const turns = score.turns.filter(
    // Without a chord that rings on, a stop would be a hole, and so would the rests in the fills of hip hop and urban.
    (move) => (move !== 'roll' || from.roll) && ((move !== 'stop' && move !== 'fill') || hasKey),
  );
  const drawMove = (moves: readonly Move[], weightOf: (move: Move) => number) =>
    moves.length > 1 ? draw(moves, (move) => suits(move, weightOf(move))) : moves[0];
  const turn = drawMove(turns, (move) => from.turns[move] ?? UNUSUAL) ?? 'break';
  const landing = drawMove(score.landings, (move) => to.landings[move] ?? 0)!;

  const forBoth = (count: number): OfEachSide<number> => {
    const pick = () => Math.floor(random() * count);
    return { a: pick(), b: pick() };
  };
  return {
    ...{ routine, exit, turn, landing },
    ...{ hook: forBoth(2), perc: forBoth(3), progression: forBoth(3) },
  };
}
