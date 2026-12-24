// One figure makes way for another. What it draws runs out of it from the hip to the toes, as the sound does, and the next
// one is drawn the same way from a beat on.
import { asShare } from '../../core/lib/share.ts';

/** How much of a figure is there: at 0 nothing yet, at 1 all of it, and at 2 all of it has gone again. */
const [NOTHING, HERE, GONE] = [0, 1, 2] as const;
/** So long the next one needs. After a tap nobody waits for a beat, and the one before it leaves in this time. */
const [COMES_MS, LEAVES_MS] = [650, 450];
/** Nothing shows for so long before the next one comes. It is made then, and a phone may need as long as three pictures. */
const EMPTY_MS = 90;

/** On its way since `fromMs`, and `from` is how much of it was there then. */
interface Start {
  readonly from: number;
  readonly fromMs: number;
}
interface Leaving<Name> extends Start {
  readonly next: Name;
  readonly goneMs: number;
  /** It goes for a beat, because the DJ sent another one, and not because somebody chose one. */
  readonly onBeat: boolean;
}

export class Change<Name extends string> {
  /** The one that is there, or on its way in or out. */
  shown: Name;
  /** How much of that one is there now. */
  way: number = HERE;
  private cameMs: number;
  private comes: Start;
  private leaving: Leaving<Name> | null = null;

  constructor(shown: Name, nowMs: number) {
    this.shown = shown;
    this.cameMs = nowMs;
    this.comes = { from: HERE, fromMs: nowMs };
  }

  /** How long the one that is there has been there. */
  thereS(nowMs: number): number {
    return (nowMs - this.cameMs) / 1000;
  }

  /** Somebody has to go on drawing. */
  get runs(): boolean {
    return this.leaving !== null || this.way !== HERE;
  }

  /** The DJ sends another one, which is to come on the beat at `beatMs`. What is on its way already goes first. */
  send(next: Name, nowMs: number, beatMs: number): void {
    const isLate = beatMs - EMPTY_MS - LEAVES_MS < nowMs;
    if (!isLate && !this.leaving && next !== this.shown) this.leave(next, nowMs, beatMs);
  }

  /** A listener chose this one. It comes as soon as it can, also while the DJ waits for a beat. */
  choose(next: Name, nowMs: number): void {
    if (next === this.shown) this.stay(nowMs);
    else if (this.leaving?.onBeat === false) this.leaving = { ...this.leaving, next };
    else this.leave(next, nowMs, null);
  }

  /** The DJ thinks better of it: the one that is there stays. What a listener chose still comes. */
  callOff(nowMs: number): void {
    if (this.leaving?.onBeat) this.stay(nowMs);
  }

  /** This one is there at once, for those who asked for less movement. */
  put(next: Name, nowMs: number): void {
    this.leaving = null;
    this.comes = { from: HERE, fromMs: nowMs };
    if (next !== this.shown) this.cameMs = nowMs;
    this.shown = next;
    this.way = HERE;
  }

  /** Goes on to this moment. Once a figure has gone, the next one is the one that is `shown`. */
  step(nowMs: number): void {
    if (this.leaving && nowMs >= this.leaving.goneMs) {
      this.shown = this.leaving.next;
      this.cameMs = this.leaving.goneMs + EMPTY_MS;
      this.comes = { from: NOTHING, fromMs: this.cameMs };
      this.leaving = null;
    }
    const { leaving, comes } = this;
    if (leaving && nowMs >= leaving.fromMs) {
      // Slowly at first, and then fast into the beat.
      const share = asShare((nowMs - leaving.fromMs) / (leaving.goneMs - leaving.fromMs));
      this.way = leaving.from + (GONE - leaving.from) * share ** 2;
    } else {
      // Fast on the beat, and then it arrives softly.
      const left = 1 - asShare((nowMs - comes.fromMs) / COMES_MS);
      this.way = HERE + (comes.from - HERE) * left ** 2;
    }
  }

  private leave(next: Name, nowMs: number, beatMs: number | null): void {
    // One that is only just coming in arrives before it goes.
    const fromMs = this.way < HERE ? this.comes.fromMs + COMES_MS : nowMs;
    const soonMs = fromMs + LEAVES_MS;
    const onBeat = beatMs !== null;
    const goneMs = onBeat
      ? Math.max(beatMs - EMPTY_MS, soonMs)
      : Math.min(this.leaving?.goneMs ?? Infinity, soonMs);
    this.leaving = { next, onBeat, from: Math.max(HERE, this.way), fromMs, goneMs };
  }

  /** Whatever has gone of the one that is there comes back. */
  private stay(nowMs: number): void {
    if (this.leaving && this.way > HERE) this.comes = { from: this.way, fromMs: nowMs };
    this.leaving = null;
  }
}
