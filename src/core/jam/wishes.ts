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
import { LOOP_BEATS, STYLE, STYLES, type Part, type StyleId } from './loops.ts';
import { browsed, dealNext, isAllowed, withSwap } from './next.ts';
import type { Beat } from './score.ts';
import type { Chapter, JamState, NextChapter, Shown, Tap, Wish } from './state.ts';

export const isWish = (tap: Tap): tap is Wish =>
  tap.type === 'lock' || tap.type === 'browse' || tap.type === 'swap' || tap.type === 'next';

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
  const tonight = upTo(state, shown);
  return tap.type === 'browse'
    ? browsed(tonight, shown, tap.step, atHand)
    : withSwap(tonight, shown, tap.part, atHand);
}

/** Whether the cell of this part, and each of the two arrows, would change the variation that is shown as the next one. */
export const canSwap = (state: JamState, part: Part, loops: Loops, moment: Moment): boolean =>
  changeBy(state, { type: 'swap', part }, loops, moment) !== null;
export const canBrowse = (state: JamState, step: 1 | -1, loops: Loops, moment: Moment): boolean =>
  changeBy(state, { type: 'browse', step }, loops, moment) !== null;
/** Whether the next variation would come sooner after a tap on `next`. */
export const canHurry = (state: JamState, moment: Moment): boolean =>
  hurried(state, moment) !== state;

/** Another variation in the place of the next one: on the same line, and in the same way where that can be. */
function placed(state: JamState, change: Shown, { beat }: Moment): JamState {
  const old = nextVariation(state, beat);
  const isWritten = old !== state.next;
  const isSameRoom = STYLE[old.style].room === STYLE[change.style].room;
  const back = isWritten ? cutAt(state, old.from) : state;
  const next = { ...change, from: old.from, after: null };
  if (!state.chapters.length) return { ...state, next: { ...next, way: old.way } };
  const line = lineAhead(back);
  // With less notice nobody would be ready for it.
  const later = line < beat + NOTICE_BEATS ? line + LOOP_BEATS : line;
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
  return withLine({ ...(isHole ? endingWith(free, 'none') : free), next: { ...next, way } }, later);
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
  const plays = upTo(state, nextVariation(state, beat)).chapters.at(-1)!;
  return broughtForward(state, Math.max(beat + NOTICE_BEATS, plays.turn[1] + LOOP_BEATS), beat);
}

/** The next variation comes on the first line from this beat on, if that is sooner than planned. */
function broughtForward(state: JamState, least: Beat, beat: Beat): JamState {
  const next = nextVariation(state, beat);
  const plays = upTo(state, next).chapters.at(-1)!;
  const planned = next.from - hingeBeats(plays.style, next.style);
  const ends = plays.phrases.filter(({ kind }) => kind !== 'hinge').map(endOf);
  const last = ends.at(-1)!;
  const line =
    ends.find((end) => end >= least) ?? last + LOOP_BEATS * Math.ceil((least - last) / LOOP_BEATS);
  if (line >= planned) return state;
  return withLine(line < state.writtenTo ? cutAt(state, line) : state, line);
}
