// A figure that plays a song of our own from its sheet, for the pictures of a video. It has no clock: whoever makes the
// pictures names a time of the song, and the same sheet and the same times give the same figure to the last bit.
import type { Sheet } from '../../core/sheet/sheet.ts';
import { Strands } from '../../core/sheet/strands.ts';
import type { BeatsPerBar } from '../../core/track.ts';
import type { Movement } from '../leg/dance.ts';
import { Dancer, type Look } from '../leg/dancer.ts';
import type { Design } from '../leg/design.ts';
import { Figure } from '../leg/figure.ts';
import type { Room } from '../leg/room.ts';
import type { Scene } from '../leg/scene.ts';
import { SheetEars } from '../leg/sheet-ears.ts';
import { showingNotes } from './beads.ts';
import { roomOf } from './layout.ts';
import type { Plan } from './plans.ts';

/** The figure never moves further than this at once, in seconds: its springs and strings are made for a screen. */
export const LONGEST_STEP_S = 1 / 60;
/**
 * A figure that begins in the middle of a song has danced for so long before its first picture, in seconds. A sound
 * needs half a second down a limb, and what a hit sets swinging has come to rest after one more.
 */
export const LEAD_S = 2;
/** The dancer is awake so long before the song begins, so that the first note finds a figure that dances. */
const AWAKE_BEFORE_S = 0.6;

/**
 * The figure of a film that is laid out so, or none where the score is alone. Beside a score its cables show the notes
 * of the parts, and they come into it as long after they have sounded as the score needs to let them go.
 */
export function playingOf(sheet: Sheet, plan: Plan, design: Design): Playing | null {
  if (!plan.figure) return null;
  return new Playing(
    sheet,
    roomOf(plan.figure),
    showingNotes(design, !!plan.score),
    plan.score?.joinS,
  );
}

/** What the dancer wants to know of a deck, besides where the song is. */
type Deck = Omit<NonNullable<Look['live']>, 'beat' | 'positionS'>;

export class Playing {
  private readonly strands: Strands;
  private readonly ears: SheetEars;
  private readonly room: Room;
  private readonly design: Design;
  private readonly deck: Deck;
  private dancer = new Dancer();
  private figure: Figure;
  /** The time of the song that the figure shows. Null before the first one. */
  private atS: number | null = null;

  /** `lateS` is how long after it has sounded a note comes into the body, in seconds: the way from a score into it. */
  constructor(sheet: Sheet, room: Room, design: Design, lateS = 0) {
    this.strands = new Strands(sheet);
    this.ears = new SheetEars(this.strands, lateS);
    this.room = room;
    this.design = design;
    this.deck = {
      // Each song has a wave of its own, by its name.
      track: { id: sheet.title, title: sheet.title },
      ready: true,
      bpm: sheet.bpm,
      // The dance only counts with it, so any whole number will do.
      beatsPerBar: Math.max(1, Math.round(sheet.beatsPerBar)) as BeatsPerBar,
      liftBars: [],
      lengthS: sheet.lengthS,
      mixWindow: null,
    };
    this.figure = new Figure(room, design);
  }

  /** What to paint. Another one after the figure began anew. */
  get scene(): Scene {
    return this.figure.scene;
  }

  /** The figure that plays. Another one after it began anew. */
  get body(): Figure {
    return this.figure;
  }

  /**
   * Moves the figure to a time of the song, from where it was. The first time, and for a time before the last one, it
   * begins anew a little earlier, so that what runs down its limbs is already on its way.
   */
  moveTo(timeS: number): void {
    if (!Number.isFinite(timeS)) throw new RangeError(`${timeS} is no time of a song`);
    if (this.atS === null || timeS < this.atS) this.beginAt(Math.max(0, timeS - LEAD_S));
    const fromS = this.atS!;
    // A hair less, or a step that a sum of fractions made too long by its last digit would become two.
    const steps = Math.ceil((timeS - fromS) / LONGEST_STEP_S - 1e-9);
    for (let step = 1; step <= steps; step++)
      this.step(step === steps ? timeS : fromS + ((timeS - fromS) * step) / steps);
  }

  /**
   * A figure at rest at this time, with a dancer that has danced since before the song began. The leg turns slowly all
   * the time, so a figure that begins in the middle stands as one that came all the way.
   */
  private beginAt(startS: number): void {
    this.dancer = new Dancer();
    const steps = Math.ceil((startS + AWAKE_BEFORE_S) / LONGEST_STEP_S);
    for (let step = 0; step < steps; step++)
      this.movementAt(startS - (steps - step) * LONGEST_STEP_S);
    // One that never moved is as good as new.
    if (this.atS !== null) this.figure = new Figure(this.room, this.design);
    this.atS = startS;
    // It stands as the dance has it from its first picture on, and is not caught at rest.
    this.ears.timeS = startS;
    this.figure.move(this.movementAt(startS), this.ears, 0);
  }

  private step(toS: number): void {
    const movement = this.movementAt(toS);
    this.ears.timeS = toS;
    this.figure.move(movement, this.ears, toS - this.atS!);
    this.atS = toS;
  }

  /** What the beat does at a time. Ask in the order of time. */
  private movementAt(timeS: number): Movement {
    const nowMs = 1000 * timeS;
    const sounds = timeS < this.strands.sheet.lengthS;
    this.dancer.setAwake(sounds, nowMs);
    // While nothing sounds the beat stands still, and the clock would learn from that.
    if (sounds) {
      const live = { ...this.deck, positionS: timeS, beat: this.strands.beatAt(timeS) };
      this.dancer.look({ phase: 'CRUISING', live, next: null, mix: null }, nowMs);
    }
    return this.dancer.movementAt(nowMs);
  }
}
