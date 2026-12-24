import type { Pack, Sound, SoundId, StyleId } from './loops.ts';
import type { Score } from './score.ts';

/**
 * As much as one song of five minutes at 48 kHz in stereo. The rule of two decoded tracks counts all loops together as
 * one, so they may not take more.
 */
export const MOST_DECODED_BYTES = 115_000_000;

/** For the owner to read out after a night with the phone. */
export interface PlayerReport {
  /** Sounds that began after their time. */
  readonly late: number;
  /** The longest time between two scores. */
  readonly longestWaitS: number;
  /** Decoded sounds that are held. */
  readonly bytes: number;
}

/** Plays loops exactly on time. Implemented by `src/audio/loop-rig.ts`. It does nothing on its own. */
export interface LoopPlayer {
  /** The audio clock in frames of 48 kHz. It stands still while paused. */
  nowFrame(): number;
  /** Decodes a file, which empties it. Resolves once it can sound. Rejects when it is too short, or as `Mixer.load`. */
  load(sound: Sound, file: ArrayBuffer): Promise<void>;
  /** Frees the memory. Harmless for one that is not there. One that sounds is stopped first, within 30 ms. */
  drop(id: SoundId): void;
  /** Must not wait for anything. A clip whose sound is not loaded is left out and counted as late. */
  play(score: Score): void;
  /**
   * The end: drums, shakers, bass and effects stop at the frame, the others go into the echo there. Resolves 3 s later,
   * when nothing is heard and no sound is held any more. The next score starts afresh.
   */
  leave(atFrame: number): Promise<void>;
  readonly report: PlayerReport;
}

/** Where the loops come from. Implemented by `src/sources/pad-source.ts`. */
export interface LoopSource {
  /** Null: the library has none, and the recorded remixes play as before. Rejects while the Mac does not answer. */
  pack(): Promise<Pack | null>;
  /** Several at a time, and none gives up another. Rejects with SourceUnreachable when it is worth trying again. */
  read(id: SoundId): Promise<ArrayBuffer>;
}

/** What one evening leaves for the next ones. */
export interface Night {
  /** Tells the evenings apart. */
  readonly seed: number;
  /** The styles in the order in which they were played. */
  readonly route: readonly StyleId[];
  readonly sounds: readonly SoundId[];
}

/** Implemented by `src/platform/nights.ts`. */
export interface NightBook {
  /** The latest first, ten at most. Only the first three still know their sounds. */
  past(): readonly Night[];
  /** Replaces what was kept of the same evening. A browser that refuses just forgets. */
  keep(night: Night): void;
}
