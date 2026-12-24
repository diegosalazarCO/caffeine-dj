// How a mix is shown: one cable after another is pulled out and a new one is plugged in. A plug runs down the leg
// with a short break before it. What is behind it moves to the next song, and what is before it still to the old one.
// The cables of the old song have become thin, so that also a still picture shows how the next one takes over.
import { asShare, partWay, smoothStep } from '../../core/lib/share.ts';

/** A plug needs this part of the mix from the thigh to the toes. The next one starts before it has arrived. */
export const RUN = 0.15;
/** Behind the plug the old movement becomes the new one over this distance, in pixels. */
const SOFT = 120;
/** In this first part of the mix the cables of the old song become thin, down to this share of their width. */
const [GETS_THIN, THIN] = [0.09, 0.5];
/** If a mix ends early, what is left of it is shown in this time. */
const REST_S = 0.8;
/** Where the plug of a cable is that has not gone over yet, and of one that has. */
const [WAITS, DONE] = [-1, Infinity];

/** How much of a front that runs down a cable has passed a place on it, from 0 to 1. All in pixels along the cable. */
export const passed = (head: number, along: number, soft = SOFT) =>
  1 - smoothStep(head - soft, head, along);

/** Where a cable goes over: 0 is the first of all, 1 the last. */
interface Turn {
  readonly order: number;
  /** In pixels. */
  readonly long: number;
  /** How high its plug is, or 0 if it goes over without one. */
  readonly plug: number;
}

export class Handover {
  /** For each cable, how far along it the end of the new one is now, in pixels. */
  readonly heads: Float64Array;
  /** 1 for each cable whose plug has arrived just now, and otherwise 0. */
  readonly landed: Uint8Array;
  private readonly turns: readonly Turn[];
  /** How much of the mix is shown, and how thin the cables of the old song are then. */
  private shown = 0;
  private old = 1;
  /** The mix is over, but not all of it has been shown. */
  private isLate = false;
  private mix: string | null = null;

  constructor(turns: readonly Turn[]) {
    this.turns = turns;
    this.heads = new Float64Array(turns.length).fill(WAITS);
    this.landed = new Uint8Array(turns.length);
  }

  get isStill(): boolean {
    return !this.isLate;
  }

  /** `mixed` is how much of the mix is over, and 0 while there is none. `mix` tells one mix from another. */
  step(mixed: number, dtS: number, mix: string | null = null): void {
    if (mixed > 0 && mix !== this.mix) {
      // The page was away since an earlier mix, and never heard of its end.
      if (!this.isLate) this.shown = 0;
      this.mix = mix;
    }
    this.isLate = this.shown > 0 && (mixed === 0 || (this.isLate && mixed < this.shown));
    // After a pause the mix is found to be a little less far than the leg has shown. Then the leg waits for it.
    this.shown = this.isLate ? this.shown + dtS / REST_S : Math.max(this.shown, mixed);
    // The next song has become the one that plays, so nobody has to go over any more.
    if (this.isLate && this.shown >= 1) {
      this.shown = mixed;
      this.isLate = false;
    }
    this.old = partWay(1, THIN, smoothStep(0, GETS_THIN, this.shown));
    for (let i = 0; i < this.heads.length; i++) {
      const { order, long, plug } = this.turns[i]!;
      const way = asShare((this.shown - order * (1 - RUN)) / RUN);
      const head = way === 0 ? WAITS : way === 1 ? DONE : way * (long + SOFT);
      this.landed[i] = plug && this.runs(i) && this.heads[i]! < long && head >= long ? 1 : 0;
      this.heads[i] = head;
    }
  }

  runs(cable: number): boolean {
    return this.heads[cable] !== WAITS && this.heads[cable] !== DONE;
  }

  /** How much a place on a cable belongs to the next song already, from 0 to 1. */
  crossedAt(cable: number, along: number): number {
    const head = this.heads[cable]!;
    if (head === WAITS) return 0;
    return head === DONE ? 1 : passed(head, along);
  }

  /** How wide a cable is at a place, against its usual width. */
  widthAt(cable: number, along: number): number {
    const head = this.heads[cable]!;
    if (head === WAITS) return this.old;
    if (head === DONE) return 1;
    const { plug } = this.turns[cable]!;
    if (!plug) return partWay(this.old, 1, this.crossedAt(cable, along));
    // The new cable ends in the grip of its plug, and the old one begins again behind the break.
    return along < head + plug ? 1 : this.old;
  }
}
