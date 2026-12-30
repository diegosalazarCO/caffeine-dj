// Moments of made-up evenings at which a test can tap, and what would be heard then. The app never imports this.
import { chapterAt, phraseAt } from './course.ts';
import { anyTap, FakeEvening } from './fake-evening.ts';
import {
  momentAt,
  nextVariation,
  type JamOptions,
  type JamState,
  type Moment,
  type Tap,
} from './jam.ts';
import type { Random } from './journey.ts';
import { SAMPLE_RATE, type Layer, type SoundId } from './loops.ts';
import { heardAt, heardIn, type Heard } from './measures.ts';
import { frameOf, type Beat } from './score.ts';

interface FakeMoment extends Moment {
  /** A copy, so that every tap starts from what came before without the ones that were tried out. */
  readonly evening: FakeEvening;
}

export const momentOf = (evening: FakeEvening): FakeMoment => ({
  ...momentAt(evening.state, evening.nowFrame),
  evening: evening.fork(),
});

/** One after the other in evenings in which somebody taps all the time. Each evening has 40 of them. */
export function moments(options: JamOptions, count: number, random: Random): readonly FakeMoment[] {
  let evening = new FakeEvening(options);
  return Array.from({ length: count }, (_, i) => {
    if (i % 40 === 0) {
      evening = new FakeEvening({ ...options, seed: options.seed + i });
      evening.start();
      evening.goOn(1);
    }
    evening.goOn(30 * random());
    while (random() < 0.5) {
      evening.tap(anyTap(evening.state, random));
      evening.goOn(random(), 0.5);
    }
    return momentOf(evening);
  });
}

/** What is heard if this is tapped, and then nothing more for so long. */
export function heardAfter({ evening }: FakeMoment, tap: Tap, seconds: number): Heard {
  evening.tap(tap);
  evening.goOn(seconds);
  return heardIn(evening.scores);
}

/** The first beat from here on at which this is so. */
export function firstBeat(from: Beat, isSo: (beat: Beat) => boolean): Beat {
  for (let beat = from; beat < from + 400; beat++) if (isSo(beat)) return beat;
  return Infinity;
}

/** Lets time go by until a tap counts from this beat on. */
export function goUpTo(evening: FakeEvening, beat: Beat): FakeEvening {
  const noticeS = 0.12;
  const atS = frameOf(evening.state.tempo, beat - 0.5) / SAMPLE_RATE - noticeS;
  return evening.goOn(atS - evening.nowS);
}

export const soundsAt = (heard: Heard, beat: Beat): Readonly<Partial<Record<Layer, SoundId>>> =>
  Object.fromEntries(
    Object.entries(heardAt(heard, beat)).map(([layer, { sound }]) => [layer, sound]),
  );

/** The new tempo has begun, and the echo of the old key still rings. */
const isEchoing = ({ tempo }: JamState, bar: Beat): boolean =>
  tempo.some(({ beat }) => beat > 0 && beat <= bar && bar < beat + 8);
export const isHinge = (state: JamState, beat: Beat): boolean =>
  phraseAt(state, beat).kind === 'hinge';
/** Another tempo is on its way, or has just begun. */
export const isBetween = (state: JamState, bar: Beat): boolean =>
  isHinge(state, bar) || isHinge(state, Math.max(0, bar - 1)) || isEchoing(state, bar);

/** Some loops are not decoded, although the Mac has them. */
export class SlowEvening extends FakeEvening {
  missing: ReadonlySet<SoundId> = new Set();
  private decoded: { readonly without: ReadonlySet<SoundId>; readonly ready: Set<SoundId> } | null =
    null;
  /** The same set until other loops are missing, as the real shelf has it. */
  override get ready(): ReadonlySet<SoundId> {
    const { missing } = this;
    if (this.decoded?.without !== missing) {
      const ready = new Set([...this.everything].filter((id) => !missing.has(id)));
      this.decoded = { without: missing, ready };
    }
    return this.decoded.ready;
  }
}

/** The variation that plays at the beat at which a tap would count. */
export const playing = (evening: FakeEvening) =>
  chapterAt(evening.state, momentAt(evening.state, evening.nowFrame).beat);

/** The variation that the card shows as the next one. */
export const shownIn = (evening: FakeEvening) =>
  nextVariation(evening.state, momentAt(evening.state, evening.nowFrame).beat);

/** The line on which the variation before the next one ends: two bars before the next one where the tempo changes. */
export function lineOf(state: JamState, beat: Beat): Beat {
  const next = nextVariation(state, beat);
  const plays = state.chapters.findLast(({ from }) => from < next.from)!;
  return next.from - (plays.room === next.room ? 0 : 8);
}

/** An evening that has played for so long. */
export function playedFor(options: JamOptions, seconds: number): FakeEvening {
  const evening = new FakeEvening(options);
  evening.start();
  return evening.goOn(seconds);
}
