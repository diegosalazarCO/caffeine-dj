// What the DJ of the loops knows and plans. Its parts share these types, and `jam.ts` hands them on to everybody else.
import type { Home, Pack, PadLayer, Part, SoundId, StyleId } from './loops.ts';
import type { Night } from './ports.ts';
import type { Beat, Clip, Gesture, Stretch } from './score.ts';

export type PhraseKind = 'open' | 'groove' | 'sing' | 'thin' | 'break' | 'peak' | 'turn' | 'hinge';
/** What the end of a phrase does. For its last bar `lift` leaves out the kick, and `hats` the bass and every drum but the hats. */
export type Ending = 'none' | 'gap' | 'lift' | 'hats' | 'stop' | 'stutter' | 'throw';
/** How a chapter begins. */
export type Way = 'open' | 'carry' | 'guest' | 'drop' | 'cut' | 'hinge';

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
}

/**
 * The loops out of which one variation is made: few songs that fit each other, so that it has a face. The first of each
 * layer is the one that it is about. The others are there for a change.
 */
export type Hand = Readonly<Record<Exclude<PadLayer, 'bass' | 'band'>, readonly SoundId[]>> & {
  /** `Loop.bed` of two bands with their basses, of one song where it has two. They can be the same. */
  readonly beds: readonly [string, string];
};

/** A genre in one of its tempos, and the songs it is played with. */
export interface Variation extends Home {
  readonly hand: Hand;
  /** For these the listener chose the song, so they wait to hear it. Missing where they chose none. */
  readonly swapped?: readonly Part[];
}

/** A variation in its place, and those that the listener has seen there. */
export interface Shown extends Variation {
  /** The listener chose it, or something in it. */
  readonly tapped: boolean;
  /** This one included, for the way back. */
  readonly seen: readonly Variation[];
  /** Which of them it is. */
  readonly at: number;
}

/** One variation, from the first beat that is its own. The next one is often of the same style, and can have another tempo. */
export interface Chapter extends Shown {
  /** Counted from 0. */
  readonly number: number;
  readonly way: Way;
  readonly from: Beat;
  /**
   * From where to where the screen shows both variations as one mix. The old one is live up to its end. It lies before
   * `from` in a drop, a cut and a hinge, and after it otherwise.
   */
  readonly turn: readonly [Beat, Beat];
  readonly phrases: readonly Phrase[];
}

/** The listener decided this. The DJ works around it until then. */
export interface Hold {
  readonly layer: PadLayer;
  /** Null: the layer stays out. */
  readonly sound: SoundId | null;
  readonly until: Beat;
}

/** The listener asked for more rounds of a variation. Which one it is keeps it from counting for the ones after it. */
export interface Again {
  /** `Chapter.number`. */
  readonly number: number;
  readonly rounds: number;
}

export interface JamState {
  readonly pack: Pack;
  readonly seed: number;
  readonly nights: readonly Night[];
  /** The styles that the listener has locked in, in the order of `STYLES`. None at all means every one. */
  readonly locked: readonly StyleId[];
  /** Taps so far. They are part of the seed of each draw, so that the same taps give the same night. */
  readonly taps: number;
  readonly tempo: readonly Stretch[];
  /** All of tonight, the last one still open. Empty before the start. */
  readonly chapters: readonly Chapter[];
  /** The one after the last of `chapters`. Before the start it is the one that will open. */
  readonly next: NextChapter;
  /** What the listener wants to hear more of. Null when nothing was asked for. */
  readonly again: Again | null;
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

export interface NextChapter extends Shown {
  /** Moves on by a phrase at a time while its loops are late. */
  readonly from: Beat;
  /** Known only once the end of the chapter before leads up to it. */
  readonly way: Way | null;
  /** What comes after it, where that was known before a tap took back what was written. */
  readonly after: NextChapter | null;
}

export interface Wait {
  readonly tap: LiveTap;
  readonly sounds: readonly SoundId[];
}

export interface Asked {
  readonly tap: LiveTap;
  /** Null for a drop. */
  readonly layer: PadLayer | null;
  readonly from: Beat;
}

/** About what comes next. Nothing of it is heard at once. */
export type Wish =
  /**
   * Which styles are locked in from now on. When the one that plays is not among them, the DJ goes to one that is, at the
   * next good place.
   */
  | { readonly type: 'lock'; readonly styles: readonly StyleId[] }
  /** Another next variation, or back to the one that was shown before it. */
  | { readonly type: 'browse'; readonly step: 1 | -1 }
  /** Another song for one part of the next variation. */
  | { readonly type: 'swap'; readonly part: Part }
  /** The next variation comes at the next line between two phrases. */
  | { readonly type: 'next' }
  /** What plays goes on for one more round before the next variation comes. After the most rounds it lets go again. */
  | { readonly type: 'again' };

/** About what plays. */
export type LiveTap =
  | { readonly type: 'layer'; readonly layer: PadLayer }
  /** One loop, from the grid in the sheet. */
  | { readonly type: 'loop'; readonly sound: SoundId }
  | { readonly type: 'guest' | 'drop' };

export type Tap = Wish | LiveTap;
