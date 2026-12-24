// `view.ts` imports these types, so this file may not import `view.ts`: what fills a whole SessionView for the live
// Remixer needs a file of its own.
import type { PadLayer, SoundId, StyleId } from '../core/jam/loops.ts';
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

/** One of the six pads that show what is heard. */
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

/** One of the pads that say where to go. */
export interface PlaceView {
  readonly style: StyleId;
  /**
   * `here` plays. `coming` was tapped, or is being mixed in. `next` is what the DJ plans. Before the start, `coming` is
   * the one that was picked. `none`: the pack has too little of it.
   */
  readonly state: 'here' | 'coming' | 'next' | 'away' | 'loading' | 'none';
  /** The listener asked for it, and it is not there yet. */
  readonly mine: boolean;
}

/** The loops of this chapter in one layer, for the grid in the sheet. */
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

/** A voice or riff of another style, from the tap that asked for it to its last beat. */
export type GuestView = { readonly style: StyleId } & (
  | { readonly state: 'loading' }
  | { readonly state: 'coming'; readonly inBeats: number }
  | { readonly state: 'in'; readonly barsLeft: number }
);

export interface JamView {
  /** In the order of `LAYERS`. */
  readonly layers: readonly LayerView[];
  /** In the order of `STYLES`, all of them. */
  readonly places: readonly PlaceView[];
  readonly guest: GuestView | null;
  /** A drop is on its way, by the DJ or a tap. */
  readonly dropInBars: number | null;
  /** Empty before the start. */
  readonly hand: readonly HandRow[];
  readonly report: JamReport;
}
