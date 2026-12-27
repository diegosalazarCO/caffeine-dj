// What the figure hears of a song of our own: its notes. Of any other song it gets twelve bands of the mixed sound and
// has to guess what is played (`hearing.ts`). Here strand n of the sheet is voice n, so each note is seen on its own
// cable: a held one opens it for as long as it sounds, and a hit is a bead that runs down the limb.
import { partWay } from '../../core/lib/share.ts';
import type { Sheet } from '../../core/sheet/sheet.ts';
import { STRAND_COUNT, type Strands } from '../../core/sheet/strands.ts';
import type { VOICE_COUNT } from './hearing.ts';
import { RUN_S, type Ears } from './sounds.ts';

/** Where the two meet: this does not compile once a sheet has more or fewer strands than the figure has voices. */
void (STRAND_COUNT satisfies typeof VOICE_COUNT);

/**
 * The thrill of the emptiest passage of a sheet. What is heard counts as calm below 0.45 (`passage.ts`), and there a
 * voice opens its cable by a sixth only: right for a quiet song that is heard, where a cable would otherwise show
 * every breath of noise. A note of a sheet is never noise. One part alone has to be seen as clearly as its notes are
 * strong. So the emptiest passage stands well above calm: there a note counts by 0.63 of what it does in the fullest
 * one, which still swings the cables 1.75 times as far. Chosen by looking at a riff alone, and at the fullest passage.
 */
export const EMPTY_THRILL = 0.72;

/**
 * A note is on a limb for about so long, in seconds. A sound that is heard runs down in half a second, which the eye
 * takes for a flicker, and a hit would be as long as the shin. Notes are there to be read.
 */
const ON_THE_LIMB_S = 2;

/**
 * How long a note takes from the top of a limb to its end, in seconds: a whole bar, or half of one, or two, whichever is
 * nearest to what the eye can read. Then the limb holds the bar that was just played, and the big toe is struck on the
 * beat, by the note that began a bar before. The other toes follow one after the other, as they always do.
 */
export function runOf({ bpm, beatsPerBar }: Pick<Sheet, 'bpm' | 'beatsPerBar'>): number {
  const barS = (60 * beatsPerBar) / bpm;
  return barS * 2 ** Math.round(Math.log2(ON_THE_LIMB_S / barS));
}

/** Answers from the notes at a time that the caller sets for each picture, and so the same every time. */
export class SheetEars implements Ears {
  /** The time of the song that sounds, in seconds. */
  timeS = 0;
  /** The figure asks how far down a limb a sound is, as the time that a heard one needs. A note takes so many times as long. */
  readonly slower: number;
  private readonly strands: Strands;
  private readonly lateS: number;

  /**
   * `lateS` is how long after it has sounded a note is seen at the top of a limb, in seconds: in a film with a score
   * it lights up there first, and comes into the body then.
   */
  constructor(strands: Strands, lateS = 0) {
    this.strands = strands;
    this.slower = runOf(strands.sheet) / RUN_S;
    this.lateS = lateS;
  }

  /** `agoS` is in the time of the limb. There is one song and no mix, so nothing ever crosses over. */
  level(voice: number, agoS: number): number {
    return this.strands.levelAt(voice, this.timeS - this.lateS - this.slower * agoS);
  }

  /** A blow comes with the sound, however late its note is seen. */
  blow(voice: number, agoS: number): number {
    return this.strands.levelAt(voice, this.timeS - this.slower * agoS);
  }

  /** How full the passage is, as how loud a heard one is: never calm, and at its fullest as loud as can be. */
  thrill(): number {
    return partWay(EMPTY_THRILL, 1, this.strands.fullnessAt(this.timeS - this.lateS));
  }
}
