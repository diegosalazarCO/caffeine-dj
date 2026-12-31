// `view.ts` imports these types, so this file may not import `view.ts`: what fills a whole SessionView for the live
// Remixer needs a file of its own.
import type { PadLayer, Part, SoundId, StyleId } from '../core/jam/loops.ts';
import type { PlayerReport } from '../core/jam/ports.ts';

export type PadState =
  /** Silent. */
  | 'out'
  /** Written down, and starts in `inBeats`. */
  | 'coming'
  | 'in'
  /** Still sounds, and stops in `inBeats`. */
  | 'leaving'
  /** Tapped, and its file is not there yet. */
  | 'loading'
  /** The hand has nothing that fits now. */
  | 'none';

/** One of the eight pads that show what is heard. */
export interface LayerView {
  readonly layer: PadLayer;
  readonly state: PadState;
  /** Whose colour the pad has: that of the loop that sounds, or comes. */
  readonly style: StyleId | null;
  readonly song: string | null;
  /** Whole beats up to the change. More than 16 only for what the listener asked for. Null when none is near. */
  readonly inBeats: number | null;
  /** The listener put it there or took it out, and the DJ leaves it alone for now. */
  readonly mine: boolean;
}

/** One of the pads of the genres. A tap locks it in, or lets it go again. */
export interface PlaceView {
  readonly style: StyleId;
  /**
   * `here` plays. `next` is what comes after it, up to the end of the mix, unless it is the same genre. Before the start it
   * is what opens. `none`: the pack has too little of it.
   */
  readonly state: 'here' | 'next' | 'away' | 'none';
  /** Locked in. When none is, the DJ plays all of them. */
  readonly isLocked: boolean;
}

/** One part of the next variation, and the song it is from. */
export interface PartView {
  readonly part: Part;
  /** Null: it is played without this part. */
  readonly song: string | null;
  /** Of that song. A guest has another one than the variation. */
  readonly style: StyleId | null;
  /** There is another song for it. */
  readonly canSwap: boolean;
}

/**
 * The variation that comes next. While it is being mixed in, this is the one after it already. Before the start it is the
 * one that opens.
 */
export interface NextView {
  readonly style: StyleId;
  /** `loading`: some of its files are not on the phone yet. It comes later when those it begins with are late. */
  readonly state: 'ready' | 'loading';
  /** Whole bars until it comes in. Null before the start. */
  readonly inBars: number | null;
  /** Its tempo in whole beats per minute, if that is another one than what plays has. Null where the tempo stays, and before the start. */
  readonly newBpm: number | null;
  /** In the order of `PARTS`, all of them. */
  readonly parts: readonly PartView[];
  readonly canGoOn: boolean;
  readonly canGoBack: boolean;
  /** The listener chose it, or something in it. */
  readonly mine: boolean;
}

/** What plays goes on for more rounds of 32 bars before the next variation comes. */
export interface AgainView {
  /** With the one under way, from 0 to 4. At 0 the next variation comes as the DJ planned it. */
  readonly rounds: number;
  /** A tap adds a round. At the most it lets go, and the next variation comes as if nobody had asked for any. */
  readonly isMost: boolean;
  /** Whether a tap does anything now. */
  readonly canTap: boolean;
}

/** The loops that can sound in one layer now, for the grid in the sheet. */
export interface HandRow {
  readonly layer: PadLayer;
  readonly loops: readonly {
    readonly sound: SoundId;
    readonly style: StyleId;
    readonly song: string;
    readonly state: PadState;
  }[];
}

/** For the owner to read out after an evening with the phone. */
export interface JamReport extends PlayerReport {
  /** The longest time in which the phone did not let the DJ look. A locked one does so about once a second. */
  readonly longestWaitS: number;
}

/** A voice or riff of a song that the variation is not made of, from the tap that asked for it to its last beat. */
export type GuestView = { readonly style: StyleId; readonly song: string } & (
  | { readonly state: 'loading' }
  | { readonly state: 'coming'; readonly inBeats: number }
  | { readonly state: 'in'; readonly barsLeft: number }
);

export interface JamView {
  /** In the order of `LAYERS`. */
  readonly layers: readonly LayerView[];
  /** In the order of `STYLES`. All of them, or in the demo only those that it has loops for. */
  readonly places: readonly PlaceView[];
  readonly next: NextView;
  readonly again: AgainView;
  readonly guest: GuestView | null;
  /** A tap on Guest would do something now: bring one in, or take out the one that is there or on its way. */
  readonly canCallGuest: boolean;
  /** A drop is on its way, by the DJ or a tap. */
  readonly dropInBars: number | null;
  /** Something plays, so the pads of the layers can be tapped. False before the start. */
  readonly isAwake: boolean;
  /** Empty before the start. It is worked out when it is read, so only the sheet that shows it may read it. */
  readonly hand: readonly HandRow[];
  readonly report: JamReport;
}
