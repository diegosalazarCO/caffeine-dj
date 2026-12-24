import type { Pack, PadLayer, SoundId, StyleId } from './loops.ts';
import type { Night } from './ports.ts';
import type { Beat, Clip, Gesture, Score, Stretch } from './score.ts';

export type PhraseKind = 'open' | 'groove' | 'sing' | 'thin' | 'break' | 'peak' | 'turn' | 'hinge';
/** What the last beats of a phrase do. */
export type Ending = 'none' | 'gap' | 'stop' | 'stutter' | 'throw';
/** How a chapter begins. `now` is for a tap. */
export type Way = 'open' | 'carry' | 'guest' | 'drop' | 'cut' | 'hinge' | 'now';

/** What sounds in each layer. */
export type Stack = Readonly<Partial<Record<PadLayer, SoundId>>>;

export interface Phrase {
  readonly kind: PhraseKind;
  readonly from: Beat;
  /** 32, or 8 for the hinge between two rooms. */
  readonly beats: number;
  /** Two halves of 4 bars, or only one in a hinge. */
  readonly halves: readonly Stack[];
  readonly ending: Ending;
}

/** The loops out of which one chapter is made, so that things come back and the chapter has a face. */
export interface Hand {
  /** `Loop.bed` of two bands with their basses. */
  readonly beds: readonly [string, string];
  readonly drums: readonly SoundId[];
  readonly shakers: readonly SoundId[];
  readonly riffs: readonly SoundId[];
  /** One is a guest from another style of the room, where one fits. */
  readonly voices: readonly SoundId[];
}

/** One style, from the first beat that is its own. */
export interface Chapter {
  /** Counted from 0. */
  readonly number: number;
  readonly style: StyleId;
  readonly way: Way;
  readonly from: Beat;
  /**
   * From where to where the screen shows both styles as one mix. The old one is live up to its end. It lies before `from`
   * in a drop, a cut and a hinge, and after it otherwise.
   */
  readonly turn: readonly [Beat, Beat];
  readonly hand: Hand;
  readonly phrases: readonly Phrase[];
  /** The listener asked for it. */
  readonly tapped: boolean;
}

/** The listener decided this. The DJ works around it until then. */
export interface Hold {
  readonly layer: PadLayer;
  /** Null: the layer stays out. */
  readonly sound: SoundId | null;
  readonly until: Beat;
}

export interface JamState {
  readonly pack: Pack;
  readonly seed: number;
  readonly nights: readonly Night[];
  /** Taps so far. They are part of the seed of each draw, so that the same taps give the same night. */
  readonly taps: number;
  readonly tempo: readonly Stretch[];
  /** All of tonight, the last one still open. Empty before the start. */
  readonly chapters: readonly Chapter[];
  /** Known from the first beat of a chapter on. */
  readonly next: { readonly style: StyleId; readonly from: Beat; readonly hand: Hand } | null;
  readonly holds: readonly Hold[];
  /** All that has been written down and is not over. */
  readonly clips: readonly Clip[];
  readonly gestures: readonly Gesture[];
  /** Everything up to here has been sent. */
  readonly writtenTo: Beat;
}

export type Tap =
  | { readonly type: 'style'; readonly style: StyleId }
  | { readonly type: 'layer'; readonly layer: PadLayer }
  /** One of the hand, from the grid in the sheet. */
  | { readonly type: 'loop'; readonly sound: SoundId }
  | { readonly type: 'guest' | 'drop' | 'next' };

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
  /** Another one for each evening. The same seed, nights and events give the same evening. */
  readonly seed: number;
  /** The latest first. */
  readonly nights: readonly Night[];
}

export function newJam(options: JamOptions): JamState {
  return notWritten(options);
}

/**
 * Pure. Answers with a score whenever what is to be heard has changed, or when less than 12 bars of it are left. A
 * score starts at least 0.12 s after `nowFrame`.
 */
export function stepJam(state: JamState, event: JamEvent): readonly [JamState, Score | null] {
  return notWritten(state, event);
}

/** Everything that should be decoded, the most urgent first: what sounds, the next 16 bars, the hand, the next opening. */
export function wantsOf(state: JamState, nowFrame: number): readonly SoundId[] {
  return notWritten(state, nowFrame);
}

/** What should be held as a file, the most urgent first: `wantsOf`, the next hand, and an opening for each style. */
export function keepsOf(state: JamState, nowFrame: number): readonly SoundId[] {
  return notWritten(state, nowFrame);
}

/** Until the DJ is there, the others can already build against the signatures. */
function notWritten(..._given: readonly unknown[]): never {
  throw new Error('not written yet');
}
