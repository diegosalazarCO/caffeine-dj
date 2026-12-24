// The DJ that plays loops in layers: a pure function from what happens to what is to be heard. It decides alone which
// style comes next and how, and a tap of the listener always wins.
import { BAR_BEATS, SAMPLE_RATE, STYLE, type Pack, type SoundId, type StyleId } from './loops.ts';
import { canOpen, beginChapter, dealAll, withEffects, writeAhead } from './chapters.ts';
import { chapterAt, gesturesFrom, scoreFrom, writeClips } from './course.ts';
import { openingOf, soundsOf } from './hand.ts';
import { diceOf, openingStyle } from './journey.ts';
import type { Night } from './ports.ts';
import { isSame } from '../lib/same.ts';
import { beatOf, type Beat, type Score } from './score.ts';
import type { JamState, NextChapter, Tap } from './state.ts';
import { withLate, withTap, type Moment } from './taps.ts';

export type * from './state.ts';
export { canBringIn, type Moment } from './taps.ts';
export type { Loops } from './chapters.ts';

type Happening =
  /** Style null: the DJ chooses. `atFrame` is the first downbeat. */
  | { readonly type: 'start'; readonly style: StyleId | null; readonly atFrame: number }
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
}

/** Less is not enough time for the player to get ready. */
const NOTICE_FRAMES = 0.12 * SAMPLE_RATE;

/** Nothing plays yet, but it is known what will open. */
export function newJam({ pack, seed, nights }: JamOptions): JamState {
  if (!Number.isInteger(seed)) throw new Error('the seed of a night is a whole number');
  const empty = {
    taps: 0,
    tempo: [],
    chapters: [],
    holds: [],
    waiting: [],
    asked: [],
    lines: [],
    clips: [],
  };
  const known = { ...empty, pack, seed, nights, gestures: [], writtenTo: 0 };
  const places = dealAll(known, new Set(pack.loops.keys()));
  return { ...known, places, next: opening({ ...known, places }, null) };
}

/** Null: the DJ's own choice, which is always the same tonight. */
function opening(
  { places, nights, seed }: Pick<JamState, 'places' | 'nights' | 'seed'>,
  picked: StyleId | null,
): NextChapter {
  const styles = [...places.keys()];
  const own = openingStyle({ styles, nights }, diceOf(seed, 1))!;
  const style = picked && places.has(picked) ? picked : own;
  return { style, from: 0, hand: places.get(style)!, way: 'open', tapped: style === picked };
}

/**
 * Pure. Answers with a score whenever what is to be heard has changed, or when less than 12 bars of it are left. A
 * score starts at least 0.12 s after `nowFrame`.
 *
 * `start` answers with null as long as the opening is not decoded: `wantsOf` then names it, and it has to be asked again.
 * A tap on a style before the start only chooses what `wantsOf` names.
 */
export function stepJam(state: JamState, event: JamEvent): readonly [JamState, Score | null] {
  if (!state.chapters.length) return stepBeforeStart(state, event);
  const moment = momentAt(state, event.nowFrame);
  const { beat } = moment;
  const written = writeAhead(state, event, beat);
  const tapped = event.type === 'tap' ? withTap(written, event.tap, event, moment) : written;
  const all = withEffects(withLate(tapped, event, moment), event, beat);
  return sent(state, all, beat, event.nowFrame);
}

/** When a tap would count. */
export function momentAt({ tempo }: Pick<JamState, 'tempo'>, nowFrame: number): Moment {
  const beat = Math.max(0, Math.ceil(beatOf(tempo, nowFrame + NOTICE_FRAMES)));
  return { now: beatOf(tempo, nowFrame), beat, bar: BAR_BEATS * Math.ceil(beat / BAR_BEATS) };
}

function stepBeforeStart(state: JamState, event: JamEvent): readonly [JamState, Score | null] {
  if (event.type === 'tick') return [state, null];
  if (event.type === 'tap') {
    const { tap } = event;
    return [tap.type === 'style' ? { ...state, next: opening(state, tap.style) } : state, null];
  }
  const chosen = opening(state, event.style);
  // The Mac can have gone since the hands were dealt.
  const isThere = canOpen(state, chosen.hand, event.atHand);
  const places = isThere ? state.places : dealAll(state, event.atHand);
  if (!places.size) return [state, null];
  const next = isThere ? chosen : opening({ ...state, places }, event.style);
  const waiting = { ...state, places, next };
  if (!canOpen(state, next.hand, event.ready)) return [waiting, null];
  const frame = Math.max(event.atFrame, Math.ceil(event.nowFrame + NOTICE_FRAMES));
  const tempo = [{ beat: 0, frame, room: STYLE[next.style].room }];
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

/** Everything that should be decoded, the most urgent first: what sounds, the next 16 bars, the hand, the next opening. */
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
  // They are small, and nothing else can take their place in a break or between two tempos. A tap can ask for the other
  // tempo at any moment, and then its first beat is a hit.
  const { room } = STYLE[last.style];
  const effects = [...pack.effects.values()].filter(
    (effect) => effect.room === room || effect.kind === 'hit',
  );
  const nextEffects = [...pack.effects.values()].filter(
    (effect) => effect.room === STYLE[next.style].room,
  );
  return unique([
    ...written,
    ...live.flatMap(({ hand }) => hand.drums.slice(0, 1)),
    ...waiting.flatMap(({ sounds }) => sounds),
    ...effects.map(({ id }) => id),
    ...soundsOf(pack, last.hand),
    ...nextEffects.map(({ id }) => id),
    ...openingOf(pack, next.hand),
    ...live.flatMap(({ hand }) => soundsOf(pack, hand)),
  ]);
}

/** What should be held as a file, the most urgent first: `wantsOf`, the next hand, and an opening for each style. */
export function keepsOf(state: JamState, nowFrame: number): readonly SoundId[] {
  const { pack, next, places } = state;
  return unique([
    ...wantsOf(state, nowFrame),
    ...soundsOf(pack, next.hand),
    ...[...places.values()].flatMap((hand) => openingOf(pack, hand)),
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
