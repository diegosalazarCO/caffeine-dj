// What the DJ of the loops knows and plans. Its parts share these types, and `jam.ts` hands them on to everybody else.
import type { Pack, PadLayer, SoundId, StyleId } from './loops.ts';
import type { Night } from './ports.ts';
import type { Beat, Clip, Gesture, Stretch } from './score.ts';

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
  /** 32, or 8 for the hinge between two rooms. Another number of whole bars where a tap cut it short or came first. */
  readonly beats: number;
  /** As planned: two halves of 4 bars, or only one in a hinge. What taps made of it is in `JamState.lines`. */
  readonly halves: readonly Stack[];
  readonly ending: Ending;
}

/**
 * What is meant to sound from a beat on, up to the next line. The short rests at the end of a phrase are not in it, as
 * nobody takes them for a change.
 */
export interface Line {
  readonly from: Beat;
  readonly stack: Stack;
  /** `Loop.bed` whose harmony counts, also while neither its bass nor its band sounds. */
  readonly bed: string;
  /** Where the loops have their first beat. */
  readonly anchor: Beat;
  /** The same for drums and shakers. After a tap on a style they already play towards its first phrase. */
  readonly beatAnchor: Beat;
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
  /** The one after the last of `chapters`. Before the start it is the one that will open. */
  readonly next: NextChapter;
  /** A hand for each style, in case it is tapped now. Known from the start of a chapter on, so its files can be there. */
  readonly places: ReadonlyMap<StyleId, Hand>;
  readonly holds: readonly Hold[];
  /** Taps that count as soon as their loops are decoded. */
  readonly waiting: readonly Wait[];
  /** Taps that are written down and not heard yet, so that another tap before them does not undo them. */
  readonly asked: readonly Asked[];
  /** What all layers with a pad play, from the first beat of tonight up to `writtenTo`. */
  readonly lines: readonly Line[];
  /** All that has been written down and is not over. */
  readonly clips: readonly Clip[];
  /** Those that have been sent and are not over. */
  readonly gestures: readonly Gesture[];
  /** Everything up to here has been written down. */
  readonly writtenTo: Beat;
}

export interface NextChapter {
  readonly style: StyleId;
  readonly from: Beat;
  readonly hand: Hand;
  /** Known only once the end of the chapter before leads up to it. */
  readonly way: Way | null;
  readonly tapped: boolean;
  /** It was open already when a tap took it back. So `places` are dealt for it, and the phone may hold their files. */
  readonly isDealt?: boolean;
}

export interface Wait {
  readonly tap: Tap;
  readonly sounds: readonly SoundId[];
  /** Only for a style: the hand that these loops are of. */
  readonly hand?: Hand;
}

export interface Asked {
  readonly tap: Tap;
  /** Null for a drop. */
  readonly layer: PadLayer | null;
  readonly from: Beat;
}

export type Tap =
  | { readonly type: 'style'; readonly style: StyleId }
  | { readonly type: 'layer'; readonly layer: PadLayer }
  /** One of the hand, from the grid in the sheet. */
  | { readonly type: 'loop'; readonly sound: SoundId }
  | { readonly type: 'guest' | 'drop' | 'next' };
