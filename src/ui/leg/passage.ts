// How loud the passage is that the leg plays, remembered for as long as a sound runs down the leg. A sound that began in
// a calm passage stays a calm one on its way to the toes, also when the song becomes loud behind it.
import { partWay, smoothStep } from '../../core/lib/share.ts';
import { Memory } from './memory.ts';

/** A passage is calm below the first of these, against the loudest of the song, and as loud as can be above the second. */
const [CALM_BELOW, LOUD_ABOVE] = [0.45, 0.95];
/** How much each voice counts in a calm passage, and how far it swings a cable there and in a loud one. */
const COUNTS_CALM = 0.16;
const [SWINGS_CALM, SWINGS_LOUD] = [0.1, 3.8];
/** What only a loud passage does begins at the first of these, and is there in full at the second. */
const [LOUD, LOUDEST] = [0.5, 0.85];
/** Cables begin to swing further over this time, in seconds, or all of them would jump at a drop. */
const SWELLS_S = 0.15;

/** It remembers so many steps, as long as a sound needs to the toes. */
const STEPS = 48;
/** What it remembers: how loud the passage was, and the same for what swings. */
const [THRILL, SWELLING, KINDS] = [0, 1, 2];

export class Passage {
  private readonly memory = new Memory(KINDS, STEPS);
  private readonly now = new Float64Array(KINDS);
  private readonly before = new Float64Array(KINDS);
  private isNew = true;

  /** `thrill` is how loud it is now, against the loudest passage of the song: from 0 to 1. */
  hear(thrill: number, dtS: number): void {
    const { memory, now, before } = this;
    if (this.isNew) {
      now.fill(thrill);
      for (let kind = 0; kind < KINDS; kind++) memory.fill(kind, thrill);
      this.isNew = false;
    }
    before.set(now);
    const swells = thrill > now[SWELLING]! ? 1 - Math.exp(-dtS / SWELLS_S) : 1;
    now[THRILL] = thrill;
    now[SWELLING] = partWay(now[SWELLING]!, thrill, swells);
    memory.pass(before, now, dtS);
  }

  /** Goes on with what another one remembers. */
  follow(other: Passage): void {
    this.memory.follow(other.memory);
    this.now.set(other.now);
    this.isNew = other.isNew;
  }

  /** How much a level counted `agoS` before now, from 0 to 1. */
  countsAgo(agoS: number): number {
    const thrill = this.memory.ago(THRILL, agoS);
    return partWay(COUNTS_CALM, 1, smoothStep(CALM_BELOW, LOUD_ABOVE, thrill));
  }
  /** How far a cable swung for it then, against its usual way. */
  swingsAgo(agoS: number): number {
    const swelling = this.memory.ago(SWELLING, agoS);
    return partWay(SWINGS_CALM, SWINGS_LOUD, smoothStep(CALM_BELOW, LOUD_ABOVE, swelling));
  }
  /** How much there was then of what only a loud passage does, from 0 to 1. */
  loudAgo(agoS: number): number {
    return smoothStep(LOUD, LOUDEST, this.memory.ago(THRILL, agoS));
  }
}
