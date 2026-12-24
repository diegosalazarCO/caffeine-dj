// When the DJ sends in another figure: as the lights change on a stage, on the first beat of a chorus or of a drop. Not
// with every song, and not more often than somebody can enjoy one.
import type { SessionView } from '../../app/view.ts';
import { PHRASE_BARS } from '../../core/grid.ts';
import type { Change } from './change.ts';

type Look = Pick<SessionView, 'phase' | 'live'>;

/** A figure stays at least this long. */
const LEAST_S = 45;
/** After this time it need not be a chorus any more. The next group of eight bars will do. */
const LONG_S = 80;
/** But a chorus that comes within so many bars is worth the wait. */
const WAITS_BARS = 16;
/** Found later than this before its beat, in bars, it is too late to make room for the next one. */
const LATE_BARS = 0.6;
/** In a song without a clear beat it comes this soon, which leaves the one before it the time to go. */
const SOON_S = 1;
/** A mix that a listener asks for begins half a second later at the earliest. So one that shows up closer to a beat than this
 *  is not on that beat: the DJ plans its own mixes on such beats too, but four bars ahead. */
const TAKEN_MS = 250;

/**
 * In how many seconds another figure should come, if that is in the bar that plays now, and otherwise null. `thereS` is
 * how long this one has been there. While two songs are mixed it stays: its cables show the mix.
 */
export function cueIn({ phase, live }: Look, thereS: number): number | null {
  if (phase !== 'CRUISING' || !live || thereS < LEAST_S) return null;
  const { beat, bpm, beatsPerBar, liftBars } = live;
  // Without a clear beat there is nothing to wait for.
  if (beat === null || bpm === null) return thereS < LONG_S ? null : SOON_S;
  const bar = beat / beatsPerBar;
  const lift = liftBars.find((at) => at > bar) ?? Infinity;
  const line = (Math.floor(bar / PHRASE_BARS) + 1) * PHRASE_BARS;
  const isLong = thereS >= LONG_S && lift > bar + WAITS_BARS;
  const left = (isLong ? line : lift) - bar;
  return left > 1 || left < LATE_BARS ? null : (left * beatsPerBar * 60) / bpm;
}

/** The hand of the DJ on the figure. It has to see every view when it comes, and may be asked again at any time after that. */
export class Cue {
  /** When the last view came. Behind a hidden page they come seldom. */
  private viewMs = 0;
  private positionS = 0;
  /** After a pause a phone may need a moment until the sound really goes on, and until then a beat is not where it seems. */
  private flows = false;
  /** When the beat is made on which the next figure comes. */
  private beatMs = 0;

  look({ live }: Look, nowMs: number): void {
    const positionS = live?.positionS ?? 0;
    this.flows = positionS - this.positionS > (nowMs - this.viewMs) / 2000;
    this.positionS = positionS;
    this.viewMs = nowMs;
  }

  /**
   * Sends in the next figure when its moment has come, if `mayChange`, and calls it off if that moment is lost. The sound is
   * heard `lagMs` after it is made.
   */
  direct<Name extends string>(
    change: Change<Name>,
    next: Name,
    view: Look,
    { audible, mayChange }: { readonly audible: boolean; readonly mayChange: boolean },
    nowMs: number,
    lagMs: number,
  ): void {
    // Nobody will hear the beat.
    if (!audible) return change.callOff(nowMs);
    if (view.phase !== 'CRUISING') {
      // Somebody asked for a mix, which may begin on that very beat.
      if (this.beatMs - nowMs > TAKEN_MS) change.callOff(nowMs);
      return;
    }
    if (!mayChange || !this.flows) return;
    const inS = cueIn(view, change.thereS(nowMs));
    if (inS === null) return;
    this.beatMs = this.viewMs + 1000 * inS;
    change.send(next, nowMs, this.beatMs + lagMs);
  }
}
