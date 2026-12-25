import type { Deck, DeckId, Leaving, Segment } from '../deck.ts';
import type { DeckStart, Lanes, Mix } from '../plan.ts';
import type { Habits, Preset, Taste } from '../style.ts';
import type { Touch, TouchStyle } from '../touches.ts';
import type { LoadedTrack } from '../transition.ts';

/** The half second is lead time for the stretch deck and for a timer that fires late. */
export const LEAD_S = 0.5;
/** Least warning a deck needs before it starts, jumps or changes tempo. */
export const MIN_LEAD_S = 0.2;
/** Least warning an effect needs. */
export const EFFECT_LEAD_S = 0.05;
/** Music that begins by itself after a longer silence would only startle somebody. */
export const LONGEST_SILENCE_S = 30 * 60;
/** A mix is sent this long before it starts, and Mix Next waits for a line of this many bars. */
export const COMMIT_BARS = 4;

export type NextTrack =
  | { readonly status: 'loading' }
  | ({ readonly status: 'ready'; readonly decision?: Decision } & LoadedTrack);

/**
 * How the live track will leave for this one. It is made when the first moment for a mix is near, and kept, because it
 * takes too long to ask all the time.
 */
export interface Decision extends Pick<Memory, 'preset' | 'leaving'> {
  /** Of the live track. On its way home it may leave the reach of the next one, or come into it. */
  readonly rate: number;
  /** Where the mix begins. */
  readonly bar: number;
  readonly maxBars: 8 | 16;
  readonly taste: Taste;
}

/** A build roll that is sounding, or about to. */
export interface RunningBuild {
  readonly startS: number;
  /** A downbeat. The listener can bring it forward by letting go. */
  readonly endS: number;
  readonly released: boolean;
}

/** What a set remembers in every phase. */
export interface Memory extends Habits {
  /** The demo hands over after this many bars alone; the studio plays tracks in full. */
  readonly maxSoloBars: number;
  readonly leaving: Leaving;
  /** What was done to a song last, to do something else next time. */
  readonly lastTouch: TouchStyle | null;
}

/** What it also remembers while music is playing. */
interface Playing extends Memory {
  readonly live: Deck;
  readonly build: RunningBuild | null;
  readonly mixRequested: boolean;
  /** The last touch of the live song: the bar that it led to, and when that is heard. */
  readonly touched: { readonly bar: number; readonly endS: number } | null;
}

export interface Idle extends Memory {
  readonly phase: 'IDLE';
  readonly reason: 'new' | 'starved' | 'error' | 'noSound';
}

/** Silent until a song is there: at the start, and when the next one is so late that the music ran out. */
export interface Analyzing extends Memory {
  readonly phase: 'ANALYZING';
  readonly failedLoads: number;
  /** From here on nobody expects music any more. */
  readonly untilS: number;
}

export interface Cruising extends Playing {
  readonly phase: 'CRUISING';
  readonly next: NextTrack;
}

/** The mix is sent and cannot change any more. */
export interface Mixing extends Playing {
  readonly phase: 'PHASE_LOCKING' | 'TRANSITIONING';
  readonly mix: Mix;
  readonly arriving: Deck;
}

/** Waiting for the old deck to free its memory, so that the third track can load. */
export interface Swapping extends Playing {
  readonly phase: 'DECK_SWAP';
}

/** The next track is late, so a phrase of the live one repeats. */
export interface Holding extends Playing {
  readonly phase: 'HOLD_LOOP';
  readonly next: NextTrack;
  readonly loop: { readonly startBar: number; readonly endBar: number; readonly jumps: number };
}

export type OnAir = Cruising | Mixing | Swapping | Holding;
export type ConductorState = Idle | Analyzing | OnAir;

/** Something the conductor has to know about. */
export type Happening =
  | { readonly type: 'start' }
  | { readonly type: 'tick' }
  | ({ readonly type: 'loaded' } & LoadedTrack)
  | { readonly type: 'loadFailed' }
  /** There is no song to load. */
  | { readonly type: 'nothingLeft' }
  | { readonly type: 'soundFailed' }
  | { readonly type: 'deckReleased' }
  | { readonly type: 'queueChanged' }
  | { readonly type: 'mixNext' }
  | { readonly type: 'setPreset'; readonly preset: Preset }
  | { readonly type: 'setLeaving'; readonly leaving: Leaving }
  | { readonly type: 'buildDown' }
  | { readonly type: 'buildUp' };

/** `now` is audio time. The core never reads a clock. */
export type ConductorEvent = Happening & { readonly now: number };

/** The master roll and high-pass while Build is held, for the whole time it may last. */
export interface BuildPlan {
  readonly startS: number;
  /** Everything is neutral again from here, unless `endBuild` brings it forward. */
  readonly endS: number;
  /** Audio time of every beat from the start on. */
  readonly beatTimesS: readonly number[];
  readonly lanes: Pick<Lanes, 'roll' | 'hpf'>;
}

/** What the mixer has to do. Every time in it is audio time and still to come. */
export type SoundCommand =
  | { readonly type: 'play'; readonly start: DeckStart }
  | { readonly type: 'mix'; readonly mix: Mix }
  | { readonly type: 'changeTempo'; readonly deck: DeckId; readonly segment: Segment }
  | {
      readonly type: 'touch';
      readonly deck: DeckId;
      readonly touch: Touch;
      /** Audio time of every beat of it, first and last included. */
      readonly beatTimesS: readonly number[];
      /** Seconds between two repeats of the echo. */
      readonly echoS: number;
    }
  /** From `segment.atS` on, jump back to `fromSourceS` whenever `toSourceS` is reached. */
  | {
      readonly type: 'loop';
      readonly deck: DeckId;
      readonly segment: Segment;
      readonly fromSourceS: number;
      readonly toSourceS: number;
    }
  /** Play on past the end of the loop. */
  | { readonly type: 'endLoop'; readonly deck: DeckId; readonly segment: Segment }
  | { readonly type: 'startBuild'; readonly build: BuildPlan }
  | { readonly type: 'endBuild'; readonly atS: number };

export type Command =
  | SoundCommand
  | { readonly type: 'loadNext' }
  /** Forget the next track, loaded or not, and free its deck. */
  | { readonly type: 'evictNext' }
  /** The deck is silent: free its memory and answer with `deckReleased`. */
  | { readonly type: 'release'; readonly deck: DeckId }
  /** Fade the deck out, then free its memory. */
  | { readonly type: 'stop'; readonly deck: DeckId };

export type Step = readonly [ConductorState, readonly Command[]];

/** What whoever starts the set may decide. */
export type SetOptions = Partial<Memory>;

export function initialState({
  preset = 'auto',
  seed = 0,
  played = [],
  routines = [],
  maxSoloBars = Infinity,
  leaving = 'end',
  lastTouch = null,
}: SetOptions = {}): Idle {
  return {
    ...{ phase: 'IDLE', reason: 'new' },
    ...{ preset, seed, played, routines, maxSoloBars, leaving, lastTouch },
  };
}

export function memory(state: Memory): Memory {
  const { preset, seed, played, routines, maxSoloBars, leaving, lastTouch } = state;
  return { preset, seed, played, routines, maxSoloBars, leaving, lastTouch };
}

export function awaitSong(state: Memory, nowS: number): Analyzing {
  const untilS = nowS + LONGEST_SILENCE_S;
  return { ...memory(state), phase: 'ANALYZING', failedLoads: 0, untilS };
}

/** What carries over between two phases in which music plays. */
export function playing({ live, build, mixRequested, touched, ...rest }: OnAir): Playing {
  return { ...memory(rest), live, build, mixRequested, touched };
}
