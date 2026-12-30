// What the listener wants to come next. Nothing of it is heard at once: what plays goes on up to a line between two
// phrases, and only what lies behind that line is written anew.
import { isSame } from '../lib/same.ts';
import {
  endingWith,
  hingeBeats,
  lineAhead,
  NOTICE_BEATS,
  withLine,
  type Loops,
} from './chapters.ts';
import { cutAt, endOf, phraseAt, phrasesOf, restFrom, type Moment } from './course.ts';
import { BAR_BEATS, LOOP_BEATS, STYLES, type Part, type SoundId, type StyleId } from './loops.ts';
import { browsed, dealNext, isAllowed, withSwap } from './next.ts';
import type { Beat } from './score.ts';
import type { Chapter, JamState, NextChapter, Shown, Tap, Wish } from './state.ts';

const WISHES: ReadonlySet<Tap['type']> = new Set(['lock', 'browse', 'swap', 'next', 'again']);
export const isWish = (tap: Tap): tap is Wish => WISHES.has(tap.type);

/** A round is as long as what people know as one part of a dance track: about a minute. */
export const ROUND_BEATS = 32 * BAR_BEATS;
/** The songs of a variation are few, and with four rounds ahead it lasts about seven and a half minutes at the slowest tempo. */
export const MOST_ROUNDS = 4;

/** The first variation whose turn has not begun at this beat. It is shown as the next one, and can still be changed. */
export const nextVariation = (
  { chapters, next }: Pick<JamState, 'chapters' | 'next'>,
  beat: Beat,
): NextChapter | Chapter =>
  chapters.find(({ number, turn }) => number > 0 && turn[0] > beat) ?? next;

/** By the time that a tap counts, the variation that the listener meant is on its way. */
const isTooLate = (state: JamState, { now, beat }: Moment): boolean =>
  nextVariation(state, now) !== nextVariation(state, beat);

/** Tonight up to the variation that this one follows. */
const upTo = (state: JamState, { from }: { readonly from: Beat }): JamState => ({
  ...state,
  chapters: state.chapters.filter((chapter) => chapter.from < from),
});

/** A tap that can do nothing leaves the state as it is. */
export function withWish(state: JamState, tap: Wish, loops: Loops, moment: Moment): JamState {
  switch (tap.type) {
    case 'lock':
      return locking(state, tap.styles, loops, moment);
    case 'next':
      return hurried(state, moment);
    case 'again':
      return withRound(state, moment);
    default: {
      const change = changeBy(state, tap, loops, moment);
      return change ? placed(state, change, moment) : state;
    }
  }
}

function changeBy(
  state: JamState,
  tap: Extract<Wish, { type: 'browse' | 'swap' }>,
  { atHand }: Loops,
  moment: Moment,
): Shown | null {
  if (isTooLate(state, moment)) return null;
  const shown = nextVariation(state, moment.beat);
  const known = answers.get(state);
  const same = known?.shown === shown && known.atHand === atHand ? known : undefined;
  const changes = same?.changes ?? new Map<string, Shown | null>();
  if (!same) answers.set(state, { shown, atHand, changes });
  const name = tap.type === 'browse' ? `browse ${tap.step}` : `swap ${tap.part}`;
  const before = changes.get(name);
  if (before !== undefined) return before;
  const tonight = upTo(state, shown);
  const change =
    tap.type === 'browse'
      ? browsed(tonight, shown, tap.step, atHand)
      : withSwap(tonight, shown, tap.part, atHand);
  changes.set(name, change);
  return change;
}

/**
 * What these taps make of a state, for the variation that is shown as the next one and the loops that are at hand. The
 * card asks about all six parts and both arrows with every tick, each answer deals a hand, and between two ticks nearly
 * always nothing has changed. A state is never changed, only replaced, and so is a set of loops: `Shelf` makes a new one
 * whenever something comes or goes. So the same three always give the same answer.
 */
const answers = new WeakMap<JamState, Answers>();
interface Answers {
  readonly shown: Shown;
  readonly atHand: ReadonlySet<SoundId>;
  readonly changes: Map<string, Shown | null>;
}

/** Whether the cell of this part, and each of the two arrows, would change the variation that is shown as the next one. */
export const canSwap = (state: JamState, part: Part, loops: Loops, moment: Moment): boolean =>
  changeBy(state, { type: 'swap', part }, loops, moment) !== null;
export const canBrowse = (state: JamState, step: 1 | -1, loops: Loops, moment: Moment): boolean =>
  changeBy(state, { type: 'browse', step }, loops, moment) !== null;
/** Whether the next variation would come sooner after a tap on `next`. */
export const canHurry = (state: JamState, moment: Moment): boolean =>
  hurried(state, moment) !== state;

/** The variation that plays, or the one that is on its way: whatever the next one follows. None before the start. */
export const playsBefore = (state: JamState, beat: Beat): Chapter | undefined =>
  upTo(state, nextVariation(state, beat)).chapters.at(-1);

/** The rounds that the listener asked for and that are not over, and whether a tap would do anything. */
export function againOf(state: JamState, moment: Moment) {
  const plays = playsBefore(state, moment.beat);
  const canTap = plays !== undefined && !isTooLate(state, moment);
  if (!plays || state.again?.number !== plays.number) return { rounds: 0, canTap };
  const left = nextVariation(state, moment.beat).from - moment.beat;
  return { rounds: Math.min(state.again.rounds, Math.ceil(left / ROUND_BEATS)), canTap };
}

/** One more round of what plays, or none at all after the most. */
function withRound(state: JamState, moment: Moment): JamState {
  const { rounds, canTap } = againOf(state, moment);
  if (!canTap) return state;
  const { beat } = moment;
  const { number } = playsBefore(state, beat)!;
  if (rounds < MOST_ROUNDS) {
    return { ...placed(state, null, moment, ROUND_BEATS), again: { number, rounds: rounds + 1 } };
  }
  const planned = lineOf(state, beat) - rounds * ROUND_BEATS;
  return broughtForward(state, Math.max(planned, beat + NOTICE_BEATS), beat);
}

/** The line on which the variation that plays ends. */
function lineOf(state: JamState, beat: Beat): Beat {
  const next = nextVariation(state, beat);
  return next.from - hingeBeats(playsBefore(state, beat)!, next);
}

/**
 * Another variation in the place of the next one, or null for the same one: on the same line, or so many beats later, and
 * in the same way where that can be.
 */
function placed(
  state: JamState,
  change: Shown | null,
  { beat }: Moment,
  delay: Beat = 0,
): JamState {
  const old = nextVariation(state, beat);
  const isWritten = old !== state.next;
  const isSameRoom = !change || old.room === change.room;
  const back = isWritten ? cutAt(state, old.from) : state;
  const next = change ? { ...change, from: old.from, after: null } : back.next;
  if (!state.chapters.length) return { ...state, next: { ...next, way: old.way } };
  const line = lineAhead(back);
  // With less notice nobody would be ready for it.
  const later = line + (delay || (line < beat + NOTICE_BEATS ? LOOP_BEATS : 0));
  const way = isSameRoom ? old.way : null;
  // A hinge begins on the line itself, and a break that leads up to a drop is of no use before one.
  const last = phrasesOf(back).at(-1)!;
  const { kind, from, ending } = last;
  const isLost =
    kind === 'hinge'
      ? !isSameRoom || later > line
      : !isSameRoom && old.way === 'drop' && kind === 'break';
  const free = isLost && from > beat ? cutAt(back, from) : back;
  // Without the cut that it was for, a stop would be a hole.
  const isHole = old.way === 'cut' && ending === 'stop' && later > line && restFrom(last) >= beat;
  const changed = { ...(isHole ? endingWith(free, 'none') : free), next: { ...next, way } };
  return withLine(
    changed,
    later === line && isDropAt(changed, line, beat) ? line + LOOP_BEATS : later,
  );
}

/**
 * Whether the next variation would be the drop of a break that plays already. That is so when the other tempo between them
 * is taken back. It would be on its way at once, before the listener has even seen what they chose.
 */
function isDropAt(state: JamState, line: Beat, beat: Beat): boolean {
  const { kind, from, beats } = phrasesOf(state).at(-1)!;
  const isBehind = kind === 'break' && from <= beat && from + beats === line;
  return isBehind && !hingeBeats(state.chapters.at(-1)!, state.next);
}

function locking(
  before: JamState,
  styles: readonly StyleId[],
  loops: Loops,
  moment: Moment,
): JamState {
  const locked = STYLES.filter((style) => styles.includes(style));
  return isSame(locked, before.locked) ? before : withLocked({ ...before, locked }, loops, moment);
}

/** While the Mac is away there can be nothing of the genres that are locked in. They count as soon as there is. */
export function withOwed(state: JamState, loops: Loops, moment: Moment): JamState {
  const coming = [nextVariation(state, moment.beat), state.next];
  const isOwed = coming.some((each) => !isAllowed(state, each));
  return isOwed ? withLocked(state, loops, moment) : state;
}

/** From here on only what is locked in comes, as far as it is at hand. */
function withLocked(before: JamState, loops: Loops, moment: Moment): JamState {
  const { beat } = moment;
  const shown = nextVariation(before, beat);
  const other = isAllowed(before, shown) ? null : dealNext(upTo(before, shown), loops.atHand);
  let state = other ? placed(before, other, moment) : before;
  // What follows it is not seen yet, but it is known.
  const allowedOnly = (after: NextChapter | null): NextChapter | null =>
    after && isAllowed(state, after) ? { ...after, after: allowedOnly(after.after) } : null;
  const next = { ...state.next, after: allowedOnly(state.next.after) };
  state = { ...state, next };
  if (!isAllowed(state, next)) {
    const following = dealNext(state, loops.atHand);
    if (following)
      state = withLine(
        { ...state, next: { ...following, from: next.from, way: null, after: null } },
        lineAhead(state),
      );
  }
  if (!state.chapters.length) return state;
  const coming = nextVariation(state, beat);
  const plays = upTo(state, coming).chapters.at(-1)!;
  if (isAllowed(state, plays) || !isAllowed(state, coming)) return state;
  // Whoever asked for rounds of what plays wants the other genre after them.
  if (againOf(state, moment).rounds) return state;
  // A tap can have cut the phrase after this one short.
  const end = endOf(phraseAt(state, beat));
  const second =
    phrasesOf(state)
      .map(endOf)
      .find((each) => each > end) ?? end + LOOP_BEATS;
  return broughtForward(state, Math.max(second, beat + NOTICE_BEATS), beat);
}

/** On the next line that is not too close, but only once the variation that plays was heard at all. */
function hurried(state: JamState, moment: Moment): JamState {
  if (!state.chapters.length || isTooLate(state, moment)) return state;
  const { beat } = moment;
  const plays = playsBefore(state, beat)!;
  return broughtForward(state, Math.max(beat + NOTICE_BEATS, plays.turn[1] + LOOP_BEATS), beat);
}

/** The next variation comes on the first line from this beat on, if that is sooner than planned. */
function broughtForward(state: JamState, least: Beat, beat: Beat): JamState {
  const planned = lineOf(state, beat);
  const plays = playsBefore(state, beat)!;
  const ends = plays.phrases.filter(({ kind }) => kind !== 'hinge').map(endOf);
  const last = ends.at(-1)!;
  const line =
    ends.find((end) => end >= least) ?? last + LOOP_BEATS * Math.ceil((least - last) / LOOP_BEATS);
  if (line >= planned) return state;
  const sooner = withLine(line < state.writtenTo ? cutAt(state, line) : state, line);
  // Whoever wants the next one now has heard enough of this one.
  return { ...sooner, again: null };
}
