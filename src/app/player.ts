import type { PadLayer, SoundId, StyleId } from '../core/jam/loops.ts';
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
  /** Goes there now. Before the start it picks where to begin, or takes that back. */
  goTo(style: StyleId): void;
  /** Takes out what sounds, or brings in what does not. */
  toggle(layer: PadLayer): void;
  /** One loop of the hand. */
  put(sound: SoundId): void;
  /** A voice or riff of another style, for 8 bars at least. */
  guest(): void;
  /** Everything thins out, and comes back at once. */
  drop(): void;
}
