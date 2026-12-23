/** Carries a beat on between two looks at it. The session gives one ten times a second, a screen wants sixty. */
export interface BeatClock {
  readonly beat: number;
  readonly atMs: number;
  /** Beats per millisecond. */
  readonly speed: number;
}

const beatsPerMs = (bpm: number) => bpm / 60_000;
/** How much of a small error each look takes away. The looks themselves come a few milliseconds early or late. */
const [NUDGE, LEARN] = [0.35, 0.06];
/** Beyond this, or after this long without a look, it is no error but a loop, a jump or another song. */
const JUMP_BEATS = 0.4;
const STALE_MS = 1000;
/** The usual time between two looks. A tap brings one sooner, and its error says little about the speed. */
const USUAL_MS = 100;

export function beatNow({ beat, atMs, speed }: BeatClock, nowMs: number): number {
  return beat + speed * (nowMs - atMs);
}

/** The clock after another look. `bpm` is for its start: later the looks teach it how fast the song goes. */
export function lookAgain(
  clock: BeatClock | null,
  beat: number,
  nowMs: number,
  bpm: number,
): BeatClock {
  const passedMs = clock ? nowMs - clock.atMs : 0;
  if (!clock || passedMs > STALE_MS) return { beat, atMs: nowMs, speed: beatsPerMs(bpm) };
  // Two looks in one moment, after a tap for example.
  if (passedMs < 1) return clock;
  const expected = beatNow(clock, nowMs);
  const error = beat - expected;
  if (Math.abs(error) > JUMP_BEATS) return { ...clock, beat, atMs: nowMs };
  return {
    beat: expected + NUDGE * error,
    atMs: nowMs,
    speed: Math.max(0, clock.speed + (LEARN * error) / Math.max(passedMs, USUAL_MS)),
  };
}

/** A place in a song, counted in beats from a first beat of a bar. */
export interface BarBeat {
  readonly beat: number;
  readonly beatsPerBar: number;
}

/** Which beat of its bar it is, from 0, and how much of that beat is over. */
export function positionInBar({ beat, beatsPerBar }: BarBeat) {
  const whole = Math.floor(beat);
  return {
    beat: ((whole % beatsPerBar) + beatsPerBar) % beatsPerBar,
    share: beat - whole,
    beatsPerBar,
  };
}
