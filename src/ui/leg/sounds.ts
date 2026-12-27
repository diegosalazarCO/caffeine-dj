// What runs down the leg: the waves of the dance and the twelve voices, read once for each row and not for each cable.
import { partWay } from '../../core/lib/share.ts';
import { FULL_TURN, type Movement, type Ripple } from './dance.ts';
import { VOICE_COUNT, type Hearing } from './hearing.ts';
import { Passage } from './passage.ts';
import { PLACES, ROWS } from './shape.ts';

/** A sound needs this long from the thigh to the toes, in seconds. */
export const RUN_S = 0.5;
/** What swings answers softly, or it would flicker: a sound rises in twice the first time, and fades in the second. */
const [RISES_S, LASTS_S] = [0.04, 0.15];
/** What the leg asks of its ears. */
export interface Ears extends Pick<Hearing, 'level' | 'thrill'> {
  /**
   * Their sounds need so many times as long down a limb as `RUN_S`, if not once: the notes of a sheet, which are there
   * to be read. Then the limb has a time of its own, which passes so many times slower than the song, and the `agoS` of
   * `level` counts in it. So whoever asks for a moment inside a step has to count that in the time of the limb too, or
   * the song would be read back and forth.
   */
  readonly slower?: number;
  /**
   * What gives a limb a blow, where that is not what its cables show at their top: in a film a note comes into the
   * body after it has sounded, and a kick still has to push the limb on the beat. Without it, `level`.
   */
  blow?(voice: number, agoS: number, crossed: number): number;
}
/** How many times slower than the song the time of a limb passes for these ears. For all that is heard, once. */
export const slowerOf = (ears: Ears): number => ears.slower ?? 1;

/** The waves are asked for at so many places, and are smooth between them. */
const PROBES = 26;
const PROBE_PLACES = Array.from({ length: PROBES }, (_, i) => i / (PROBES - 1));
/** For each row the first of the four probes around it, and what each of them counts (Catmull-Rom). */
const NEAR = Uint8Array.from(PLACES, (s) => Math.min(PROBES - 2, Math.floor(s * (PROBES - 1))));
const WEIGHTS = Float64Array.from(
  PLACES.flatMap((s, row) => {
    const t = s * (PROBES - 1) - NEAR[row]!;
    const [square, cube] = [t * t, t * t * t];
    return [
      (-t + 2 * square - cube) / 2,
      (2 - 5 * square + 3 * cube) / 2,
      (t + 4 * square - 3 * cube) / 2,
      (cube - square) / 2,
    ];
  }),
);
/** A cable so far round the leg, in turns, shows how the crests wind. Less than half a turn of theirs lies between. */
const AROUND = 0.25;

/** For each row: what is left of a sound that was at the next one, and how much of the leg it stands for. */
const FADES_TO = Float64Array.from(PLACES, (s, row) =>
  Math.exp((-RUN_S * ((PLACES[row + 1] ?? s) - s)) / LASTS_S),
);
const LONG = Float64Array.from(
  PLACES,
  (_, row) => (PLACES[Math.min(ROWS - 1, row + 1)]! - PLACES[Math.max(0, row - 1)]!) / 2,
);
const LONG_SUMS = Float64Array.from({ length: ROWS + 1 }, (_, row) =>
  LONG.slice(0, row).reduce((a, b) => a + b, 0),
);
/** The first and the last row that a sound passes within `RISES_S` before and after each. */
const near = (row: number) => (s: number) => Math.abs(s - PLACES[row]!) * RUN_S <= RISES_S;
const FROM = Uint8Array.from(PLACES, (_, row) => PLACES.findIndex(near(row)));
const TO = Uint8Array.from(PLACES, (_, row) => PLACES.findLastIndex(near(row)));

/** The wave of one song at one moment: how far it pushes the cable at the front, out and around, for each row. */
export class Wave {
  readonly out = new Float64Array(ROWS);
  readonly around = new Float64Array(ROWS);
  /** How the crests wind around the leg, in turns. */
  winds = 0;
  private readonly probesOut = new Float64Array(PROBES);
  private readonly probesAround = new Float64Array(PROBES);

  /** `reach` is how far it may push at each row. */
  read(ripple: Ripple | null, reach: Float64Array): void {
    const { out, around, probesOut, probesAround } = this;
    if (!ripple) {
      out.fill(0);
      around.fill(0);
      return;
    }
    const push = ripple.prepare(PROBE_PLACES);
    const front = push(0);
    let [strongest, best] = [0, 0];
    for (let i = 0; i < PROBES; i++) {
      const at = front(i);
      probesOut[i] = at[0];
      probesAround[i] = at[1];
      const strength = Math.hypot(at[0], at[1]);
      if (strength > strongest) [strongest, best] = [strength, i];
    }
    if (strongest > 0) {
      const [beside, besideAround] = push(AROUND)(best);
      const [a, b] = [probesOut[best]!, probesAround[best]!];
      const [cos, sin] = [beside * a + besideAround * b, beside * b - besideAround * a];
      this.winds = Math.atan2(sin, cos) / FULL_TURN / AROUND;
    }
    for (let row = 0; row < ROWS; row++) {
      out[row] = reach[row]! * between(probesOut, row);
      around[row] = reach[row]! * between(probesAround, row);
    }
  }
}

function between(probes: Float64Array, row: number): number {
  const near = NEAR[row]!;
  return (
    WEIGHTS[4 * row]! * probes[Math.max(0, near - 1)]! +
    WEIGHTS[4 * row + 1]! * probes[near]! +
    WEIGHTS[4 * row + 2]! * probes[near + 1]! +
    WEIGHTS[4 * row + 3]! * probes[Math.min(PROBES - 1, near + 2)]!
  );
}

/** Everything that one song does to the leg at one moment. */
export class Song {
  readonly wave = new Wave();
  /** How strong each voice is at each row, one voice after the other. */
  readonly levels = new Float32Array(VOICE_COUNT * ROWS);
  /** The same without steep steps, for all that swings. */
  readonly softLevels = new Float32Array(VOICE_COUNT * ROWS);
  /** How far a cable swings for them at each row, and how much of it only a loud passage does, from 0 to 1. */
  readonly swings = new Float32Array(ROWS);
  readonly loud = new Float32Array(ROWS);
  readonly passage = new Passage();
  private readonly counts = new Float32Array(ROWS);
  private readonly sums = new Float64Array(ROWS + 1);

  /** `crossed` is 0 for the song that plays, and 1 for the one that comes in. */
  hear(ears: Ears, crossed: 0 | 1, energy: number, dtS: number): void {
    const { passage, counts, swings, loud, levels } = this;
    // In the time of the limb, so that a sound keeps the passage in which it began all the way down.
    passage.hear(energy && ears.thrill(crossed), dtS / slowerOf(ears));
    for (let row = 0; row < ROWS; row++) {
      const agoS = RUN_S * PLACES[row]!;
      counts[row] = energy * passage.countsAgo(agoS);
      swings[row] = passage.swingsAgo(agoS);
      loud[row] = energy * passage.loudAgo(agoS);
    }
    for (let voice = 0; voice < VOICE_COUNT; voice++)
      for (let row = 0; row < ROWS; row++)
        levels[voice * ROWS + row] =
          energy && counts[row]! * ears.level(voice, RUN_S * PLACES[row]!, crossed);
    for (let voice = 0; voice < VOICE_COUNT; voice++) this.soften(voice * ROWS);
  }

  /** Further down the leg is further back in time. So a sound fades up the leg here. `first` is the first row of a voice. */
  private soften(first: number): void {
    const { levels, softLevels, sums } = this;
    let lasts = 0;
    for (let row = ROWS - 1; row >= 0; row--) {
      lasts = Math.max(levels[first + row]!, lasts * FADES_TO[row]!);
      softLevels[first + row] = lasts;
    }
    // The mean over the time around each row.
    for (let row = 0; row < ROWS; row++)
      sums[row + 1] = sums[row]! + softLevels[first + row]! * LONG[row]!;
    for (let row = 0; row < ROWS; row++) {
      const from = FROM[row]!;
      const to = TO[row]!;
      softLevels[first + row] =
        (sums[to + 1]! - sums[from]!) / (LONG_SUMS[to + 1]! - LONG_SUMS[from]!);
    }
  }
}

/** The song that plays, and the one that comes in. Without a mix both are the same. */
export class Sounds {
  readonly live = new Song();
  readonly next = new Song();
  private isMixing = false;
  private energy = 0;

  /** What the leg hears now, `dtS` after the last time. */
  hear(ears: Ears, { next, energy }: Movement, dtS: number): void {
    // The next song has become the one that plays, and its sounds are still on the leg.
    if (this.isMixing && !next) this.live.passage.follow(this.next.passage);
    this.isMixing = next !== null;
    this.energy = energy;
    this.live.hear(ears, 0, energy, dtS);
    this.next.hear(ears, next ? 1 : 0, energy, dtS);
  }

  /** Where the waves are now. `reach` is how far they may push at each row. */
  ripple({ live, next }: Movement, reach: Float64Array): void {
    this.live.wave.read(live, reach);
    this.next.wave.read(next ?? live, reach);
  }

  /** How strong a voice was `agoS` before now, for a cable that has gone over to the next song by `crossed`. */
  level(ears: Ears, voice: number, agoS: number, crossed: number): number {
    if (this.energy === 0) return 0;
    const counts = partWay(
      this.live.passage.countsAgo(agoS),
      this.next.passage.countsAgo(agoS),
      crossed,
    );
    return this.energy * counts * ears.level(voice, agoS, crossed);
  }

  /** How strong a voice is for what answers it at once, as the limb does a kick. See `Ears.blow`. */
  blow(ears: Ears, voice: number, agoS: number, crossed: number): number {
    if (!ears.blow) return this.level(ears, voice, agoS, crossed);
    if (this.energy === 0) return 0;
    const counts = partWay(
      this.live.passage.countsAgo(agoS),
      this.next.passage.countsAgo(agoS),
      crossed,
    );
    return this.energy * counts * ears.blow(voice, agoS, crossed);
  }
}
