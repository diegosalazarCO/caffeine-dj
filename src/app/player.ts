import type { PadLayer, Part, SoundId, StyleId } from '../core/jam/loops.ts';
import type { Session } from './session.ts';

/** What the interface uses of whoever plays. `Session` has it already, and `Booth` has it for both DJs. */
export type Player = Pick<
  Session,
  | 'subscribe'
  | 'refresh'
  | 'setWish'
  | 'search'
  | 'queueNext'
  | 'start'
  | 'setPaused'
  | 'mixNext'
  | 'setPreset'
  | 'setLeaving'
  | 'holdBuild'
  | 'movePad'
  | 'releasePad'
  | 'hear'
>;

/** What `main.ts` needs besides. */
export type Runner = Player & Pick<Session, 'tick' | 'lose' | 'choices'>;

/** The pads of the live Remixer. Without effect while the other DJ plays. The demo has none. */
export interface Board {
  /** Locks a genre in, or lets it go. What plays goes on up to the next good place. Also before the start. */
  lock(style: StyleId): void;
  /** Another next variation, or back to the one that was shown before it. Also before the start. */
  browse(step: 1 | -1): void;
  /** Another song for one part of the next variation. Also before the start. `mixNext` brings the variation in. */
  swap(part: Part): void;
  /** What plays goes on for one more round before the next variation comes. After the most rounds, it lets go again. */
  again(): void;
  /** Takes out what sounds, or brings in what does not. */
  toggle(layer: PadLayer): void;
  /** One loop of the grid. */
  put(sound: SoundId): void;
  /** A voice or riff of another song, rather of another style, for 8 bars at least. */
  guest(): void;
  /** Everything thins out, and comes back at once. */
  drop(): void;
}
