// The DJ that plays loops in layers: a pure function from what happens to what is to be heard. It decides alone which
// variation comes next and how, and a tap of the listener always wins.
import { isSame } from '../lib/same.ts';
import { beginChapter, withEffects, writeAhead } from './chapters.ts';
import { chapterAt, gesturesFrom, scoreFrom, writeClips, type Moment } from './course.ts';
import { openingOf, soundsOf } from './hand.ts';
import {
  BAR_BEATS,
  DRUM_LAYERS,
  SAMPLE_RATE,
  STYLE,
  STYLES,
  type Pack,
  type RoomId,
  type SoundId,
  type StyleId,
} from './loops.ts';
import { canOpen, dealNext, isAllowed } from './next.ts';
import type { Night } from './ports.ts';
import { beatOf, type Beat, type Score } from './score.ts';
import type { Hand, JamState, Shown, Tap, Way } from './state.ts';
import { withLate, withTap, withTime } from './taps.ts';
import { isWish, withWish } from './wishes.ts';

export type * from './state.ts';
export type { Loops } from './chapters.ts';
export type { Moment } from './course.ts';
export { canBringIn, canCallGuest, isGuest, loopsFor } from './taps.ts';
export {
  againOf,
  canBrowse,
  canHurry,
  canSwap,
  MOST_ROUNDS,
  nextVariation,
  ROUND_BEATS,
} from './wishes.ts';

type Happening =
  /** `atFrame` is the first downbeat. What opens is `JamState.next`. */
  | { readonly type: 'start'; readonly atFrame: number }
  | { readonly type: 'tick' }
  | { readonly type: 'tap'; readonly tap: Tap };

export type JamEvent = Happening & {
  readonly nowFrame: number;
  /** Decoded, so it can sound now. */
  readonly ready: ReadonlySet<SoundId>;
  /** Decoded, held as a file, or to be had from the Mac. The DJ plans with nothing else. */
  readonly atHand: ReadonlySet<SoundId>;
};

export interface JamOptions {
  readonly pack: Pack;
  /** Another whole number for each evening. The same seed, nights and events give the same evening. */
  readonly seed: number;
  /** The latest first. */
  readonly nights: readonly Night[];
  /** The styles that are locked in from the start. None at all means every one. */
  readonly locked?: readonly StyleId[];
}

/** Less is not enough time for the player to get ready. */
const NOTICE_FRAMES = 0.12 * SAMPLE_RATE;

/** Nothing plays yet, but it is known what will open. */
export function newJam({ pack, seed, nights, locked = [] }: JamOptions): JamState {
  if (!Number.isInteger(seed)) throw new Error('the seed of a night is a whole number');
  const tonight = {
    ...{ pack, seed, nights, taps: 0, chapters: [] },
    locked: STYLES.filter((style) => locked.includes(style)),
  };
  const empty = {
    tempo: [],
    again: null,
    holds: [],
    waiting: [],
    asked: [],
    lines: [],
    clips: [],
    gestures: [],
  };
  // A style that is in the pack has enough for a hand.
  const next = opening(dealNext(tonight, new Set(pack.loops.keys()))!);
  return { ...tonight, ...empty, next, writtenTo: 0 };
}

const opening = (shown: Shown) => ({ ...shown, from: 0, way: 'open' as Way, after: null });

/**
 * Pure. Answers with a score whenever what is to be heard has changed, or when less than 12 bars of it are left. A
 * score starts at least 0.12 s after `nowFrame`.
 *
 * `start` answers with null as long as the opening is not decoded: `wantsOf` then names it, and it has to be asked again.
 * Before that, `lock`, `browse` and `swap` count for what opens, and the other taps do nothing.
 */
export function stepJam(state: JamState, event: JamEvent): readonly [JamState, Score | null] {
  if (!state.chapters.length) return stepBeforeStart(state, event);
  const moment = momentAt(state, event.nowFrame);
  const { beat } = moment;
  const written = withTime(state, event, moment);
  const tapped = event.type === 'tap' ? withTap(written, event.tap, event, moment) : written;
  const all = withEffects(withLate(tapped, event, moment), event, beat);
  return sent(state, all, beat, event.nowFrame);
}

const BEFORE: Moment = { now: 0, beat: 0, bar: 0 };

/** When a tap would count. */
export function momentAt({ tempo }: Pick<JamState, 'tempo'>, nowFrame: number): Moment {
  if (!tempo.length) return BEFORE;
  const beat = Math.max(0, Math.ceil(beatOf(tempo, nowFrame + NOTICE_FRAMES)));
  return { now: beatOf(tempo, nowFrame), beat, bar: BAR_BEATS * Math.ceil(beat / BAR_BEATS) };
}

function stepBeforeStart(state: JamState, event: JamEvent): readonly [JamState, Score | null] {
  if (event.type === 'tick') return [state, null];
  if (event.type === 'tap') {
    const { tap } = event;
    const tapped = { ...state, taps: state.taps + 1 };
    return [isWish(tap) ? withWish(tapped, tap, event, BEFORE) : state, null];
  }
  const { pack } = state;
  // The Mac can have gone since the opening was dealt, or come back since its genre was locked out.
  const isRight = isAllowed(state, state.next) && canOpen(pack, state.next.hand, event.atHand);
  const other = isRight ? null : dealNext(state, event.atHand);
  const waiting = other ? { ...state, next: opening(other) } : state;
  if (!canOpen(pack, waiting.next.hand, event.ready)) return [waiting, null];
  const frame = Math.max(event.atFrame, Math.ceil(event.nowFrame + NOTICE_FRAMES));
  const tempo = [{ beat: 0, frame, room: STYLE[waiting.next.style].room }];
  const begun = beginChapter({ ...waiting, tempo }, event, 'open');
  return sent(state, withEffects(writeAhead(begun, event, 0), event, 0), 0, event.nowFrame);
}

/** What the player has to know, if anything is new. */
function sent(
  before: JamState,
  state: JamState,
  from: Beat,
  nowFrame: number,
): readonly [JamState, Score | null] {
  const gestures = gesturesFrom(state, from);
  const isNew = gestures.some((gesture) => !state.gestures.includes(gesture));
  if (state === before && !isNew) return [state, null];
  const now = beatOf(state.tempo, nowFrame);
  const next: JamState = {
    ...state,
    gestures,
    holds: state.holds.filter(({ until }) => until > now),
    asked: state.asked.filter((each) => each.from > now),
    clips: writeClips(state, from).filter(({ to }) => to === null || to > now),
  };
  const score = scoreFrom(next, from);
  // Not every tap can do something.
  const isKnown = before.clips.length > 0 && isSame(score, scoreFrom(before, from));
  return [next, isKnown ? null : score];
}

// ===== What has to be there =====

/** Everything that should be decoded, the most urgent first: what sounds, what is written, the hands of now and of next. */
export function wantsOf(state: JamState, nowFrame: number): readonly SoundId[] {
  const { pack, chapters, next, clips, waiting, tempo } = state;
  if (!chapters.length) return soundsOf(pack, next.hand);
  const now = beatOf(tempo, nowFrame);
  const written = clips
    .filter(({ to }) => to === null || to > now)
    .toSorted((a, b) => a.from - b.from)
    .map(({ sound }) => sound);
  const last = chapters.at(-1)!;
  // The one that still plays while the next one is written already. Only a tap can ask for the rest of its hand, but its
  // drums have to be there in case the listener takes out everything else.
  const live = [chapterAt(state, Math.max(0, now))].filter((chapter) => chapter !== last);
  const drumsOf = ({ hand }: { readonly hand: Hand }) =>
    DRUM_LAYERS.flatMap((layer) => hand[layer].slice(0, 1));
  // They are small, and nothing else can take their place in a break or between two tempos.
  const effectsOf = (room: RoomId) =>
    [...pack.effects.values()].filter((effect) => effect.room === room).map(({ id }) => id);
  return unique([
    ...written,
    ...live.flatMap(drumsOf),
    ...waiting.flatMap(({ sounds }) => sounds),
    ...effectsOf(STYLE[last.style].room),
    ...soundsOf(pack, last.hand),
    ...effectsOf(STYLE[next.style].room),
    ...soundsOf(pack, next.hand),
    ...live.flatMap(({ hand }) => soundsOf(pack, hand)),
  ]);
}

/** What should be held as a file, the most urgent first: `wantsOf`, and the way back to what was shown before. */
export function keepsOf(state: JamState, nowFrame: number): readonly SoundId[] {
  const { pack, next } = state;
  const { seen, at, after } = next;
  return unique([
    ...wantsOf(state, nowFrame),
    ...(after ? soundsOf(pack, after.hand) : []),
    ...[seen[at - 1], seen[at + 1]].flatMap((each) => (each ? openingOf(pack, each.hand) : [])),
  ]);
}

const unique = <T>(all: readonly T[]): readonly T[] => [...new Set(all)];

/** What this evening leaves for the next ones: what was heard up to now. */
export function nightOf({ seed, chapters, lines, tempo }: JamState, nowFrame: number): Night {
  if (!chapters.length) return { seed, route: [], sounds: [] };
  const now = beatOf(tempo, nowFrame);
  const heard = lines.filter(({ from }) => from <= now);
  return {
    seed,
    route: chapters.filter(({ from }) => from <= now).map(({ style }) => style),
    sounds: unique(heard.flatMap(({ stack }) => Object.values(stack))),
  };
}
