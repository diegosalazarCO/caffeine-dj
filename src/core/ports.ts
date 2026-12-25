import type { OpenBroadcast, StudioStatus, SyncRequest } from './bridge-api.ts';
import type { SoundCommand } from './conductor/state.ts';
import type { DeckId } from './deck.ts';
import type { Genre } from './genre.ts';
import type { TrackProfile } from './profile.ts';
import type { TrackAnalysis } from './track.ts';

/** Two decks and the listener's effects. Implemented by `src/audio`. */
export interface Mixer {
  /** The audio clock, in seconds. It stands still while paused. */
  nowS(): number;
  /** Also unlocks the sound, so the first call has to happen inside the listener's tap. */
  resume(): Promise<void>;
  /** Fades out before it stops the clock. */
  pause(): Promise<void>;
  /**
   * Decodes a file onto a free deck and resolves once it can start. Rejects with a message the listener
   * can read, or with SourceUnreachable or SoundNotStarted when the file is not to blame.
   */
  load(deck: DeckId, file: ArrayBuffer): Promise<void>;
  /** Resolves when the memory is free. Harmless on an empty deck, and never rejects. */
  unload(deck: DeckId): Promise<void>;
  /** Resolves when the deck is silent. */
  fadeOut(deck: DeckId): Promise<void>;
  /** Schedules what the conductor decided. Must not wait for anything. */
  run(command: SoundCommand): void;
  /**
   * The band may play these genres soon. Fetches and makes their sounds. Never rejects, and may be called again: only the
   * latest call counts, and after one without genres nothing has to be kept. A bridge can come without it.
   */
  prepareBand(genres: readonly Genre[]): Promise<void>;
  /** The pad follows the finger at once. Both axes go from -1 to 1 and are neutral at 0. */
  movePad(x: number, y: number): void;
  /** Starts the way back to neutral now and arrives at `neutralAtS`, a quarter-beat line. */
  releasePad(neutralAtS: number): void;
  /**
   * What is heard of a deck now, after its fader and the listener's effects: the power in each of the bands
   * of `src/core/dsp/bands.ts`, 1 for a full-scale tone. The next call may use the same array. Null
   * before there is any sound.
   */
  hear(deck: DeckId): Float32Array | null;
  /** How long after `nowS` it leaves the speakers or the headphones, in seconds, as far as we know. */
  lagS(): number;
}

/** The recordings of the band. Implemented by `src/sources`. */
export interface Kits {
  /**
   * The encoded file of a kit. Rejects when it cannot be had. Decoding empties the buffer, so every call hands out another
   * one.
   */
  read(file: string): Promise<ArrayBuffer>;
}

/** Where tracks come from: the demo set or the owner's Mac. Implemented by `src/sources`. */
export interface TrackSource {
  crates(): Promise<readonly Crate[]>;
  /**
   * Rejects with SourceUnreachable when it is worth trying again later. Only the latest call matters: a
   * source may give up the ones before it.
   */
  read(trackId: string): Promise<TrackFile>;
}

export interface TrackFile {
  /** Encoded. Decoding empties it, so every call hands out another one. */
  readonly audio: ArrayBuffer;
  readonly analysis: TrackAnalysis;
}

/** The Mac that holds the owner's music. The demo has none. Implemented by `src/sources`. */
export interface Studio {
  /** Rejects with SourceUnreachable while the Mac does not answer. */
  status(): Promise<StudioStatus>;
  /** Starts a download on the Mac. Rejects with a sentence to show when the Mac refuses. */
  startSync(request: SyncRequest): Promise<void>;
}

/** Gets a recording piece by piece. Each one is only of use after all those before it. */
export type AnyPiece = (piece: ArrayBuffer) => void;

/** Records what the listener hears. */
export interface Recorder {
  /** Returns how to stop it. Throws before there is any sound. */
  record(onPiece: AnyPiece): () => void;
}

/** The way from this page to other devices. */
export interface Antenna {
  /** Rejects with a sentence to show when it cannot begin. */
  open(): Promise<OpenBroadcast>;
  /**
   * Pieces are counted from 0, so that one may be sent again. An empty one ends the broadcast. Rejects with
   * SourceUnreachable when another try may help.
   */
  send(code: string, number: number, piece: ArrayBuffer): Promise<void>;
}

export interface Crate {
  readonly id: string;
  readonly name: string;
  /** Somebody chose this order, as for the demo set. Otherwise the DJ may put neighbours that mix well. */
  readonly keepOrder: boolean;
  /** Where its songs were downloaded from, so that new ones can be fetched. */
  readonly playlistUrl?: string;
  /** There are always more where these came from. */
  readonly isMix?: boolean;
  readonly tracks: readonly Track[];
}

export interface Track {
  readonly id: string;
  /** The same in every playlist that holds this song. Left out, `id` is unique already. */
  readonly songId?: string;
  readonly title: string;
  readonly artist?: string;
  /** For the order of the set. Missing until the track has been analysed. */
  readonly profile?: TrackProfile;
  /** A picture for the lock screen. */
  readonly coverUrl?: string;
  /** Shown beside the track: CC BY asks for credit where people can see it. */
  readonly credit?: Credit;
}

export interface Credit {
  readonly license: string;
  readonly licenseUrl: string;
  readonly sourceUrl: string;
}

/** The library cannot be reached right now, as when the Mac sleeps. The file itself may be fine. */
export class SourceUnreachable extends Error {
  override readonly name = 'SourceUnreachable';
}

/** The mixer itself does not work, so no file would play. The next start tries again. */
export class SoundNotStarted extends Error {
  override readonly name = 'SoundNotStarted';
}
