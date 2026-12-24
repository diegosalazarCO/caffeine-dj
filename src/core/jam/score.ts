import type { Lanes } from '../plan.ts';
import { ROOMS, type Layer, type RoomId, type SoundId } from './loops.ts';

/** Counted from the start of the session and on through all rooms. A bar line is a multiple of 4. */
export type Beat = number;

/** From `beat` on, which is heard at `frame`, the beats are as long as in this room. */
export interface Stretch {
  readonly beat: Beat;
  /** Of the audio clock, at 48 kHz. Whole. */
  readonly frame: number;
  readonly room: RoomId;
}

/** Gestures cannot be taken back, so the DJ sends only those that begin within so many beats. */
export const GESTURES_AHEAD_BEATS = 8;

/** One sound in one layer. Layer, sound, `from` and `anchor` together say which one it is, from score to score. */
export interface Clip {
  readonly layer: Layer;
  readonly sound: SoundId;
  readonly from: Beat;
  /** Null: until a later score says otherwise. */
  readonly to: Beat | null;
  /** Where the sound has its first beat, so that one that joins in bar 5 plays its own bar 5. Never after `from`. */
  readonly anchor: Beat;
}

/** What the DJ does with the whole band. Everything is neutral again at the end, but for an echo that rings out. */
export interface Gesture {
  readonly at: Beat;
  readonly beats: number;
  /** For a `DeckStrip`, with beats counted from `at`. */
  readonly lanes: Lanes;
}

/**
 * Everything that is to be heard from `from` on. Whatever was sent before counts only up to there. So a tap, a change of
 * style and the DJ's own next phrase are the same thing: another score.
 */
export interface Score {
  /** A whole beat. */
  readonly from: Beat;
  /** Those that begin at `from` or later, and the one before them. In order. */
  readonly tempo: readonly Stretch[];
  /**
   * All that sound at `from` or later, each with the `from` it really had. Two in one layer never overlap. The last ones
   * have no end: if nobody sends another score, the band plays on. All of them are decoded: one that is still on its way
   * comes with a later score.
   */
  readonly clips: readonly Clip[];
  /**
   * Those that begin before `from` + `GESTURES_AHEAD_BEATS` and are not over at `from`. They cannot be taken back, so later
   * ones are not sent yet, and one that was sent stays as it was.
   */
  readonly gestures: readonly Gesture[];
}

/** Exact for whole beats: always a whole frame. */
export function frameOf(tempo: readonly Stretch[], beat: Beat): number {
  const stretch = lastOf(tempo, (each) => each.beat <= beat);
  return stretch.frame + (beat - stretch.beat) * ROOMS[stretch.room].beatFrames;
}

export function beatOf(tempo: readonly Stretch[], frame: number): Beat {
  const stretch = lastOf(tempo, (each) => each.frame <= frame);
  return stretch.beat + (frame - stretch.frame) / ROOMS[stretch.room].beatFrames;
}

/** Before the first stretch, beats are counted back from it. */
function lastOf(tempo: readonly Stretch[], hasBegun: (stretch: Stretch) => boolean): Stretch {
  const stretch = tempo.findLast(hasBegun) ?? tempo[0];
  if (!stretch) throw new Error('without a tempo there are no beats');
  return stretch;
}
