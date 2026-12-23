// What the leg hears: twelve voices from the kick to the cymbals. Each goes from 0, when nothing in it stands out, to
// 1, and is remembered for a while, so that a sound can be seen running down the leg.
import type { Heard } from '../../app/session.ts';
import { powerToDb } from '../../core/lib/decibels.ts';
import { asShare, partWay } from '../../core/lib/share.ts';
import { Memory, STEP_S } from './memory.ts';

/** First and last band of each voice, from those of `src/core/dsp/bands.ts`, and how long it fades, in seconds. */
const VOICES = [
  [0, 2, 0.1],
  [3, 5, 0.12],
  [6, 8, 0.15],
  [9, 10, 0.17],
  [11, 12, 0.18],
  [13, 14, 0.18],
  [15, 16, 0.17],
  [17, 18, 0.17],
  [19, 21, 0.14],
  [22, 24, 0.12],
  [25, 27, 0.1],
  [28, 31, 0.09],
] as const;
/** The kick is 0. */
export const VOICE_COUNT = VOICES.length;

/** So many steps are remembered for each voice, and after the voices for how loud the passage was. */
const STEPS = 96;
const THRILL = VOICE_COUNT;
/** Bluetooth can be later than this, but then the leg would need a longer memory. */
const LONGEST_LAG_S = 0.6;
/** What the leg may ask for, besides the lag. */
export const LONGEST_AGO_S = STEPS * STEP_S - LONGEST_LAG_S - 2 * STEP_S;

/** Fast up, but not at once, or the head of a pulse would be a cliff on the leg. */
const RISE_S = 0.03;
/** A sound that goes on is less exciting than one that begins. After this time only this part of it counts. */
const [BORED_S, BORED] = [0.3, 0.72];
const LOUDER = 1.45;
/** Less than this moves nothing, so that a pulse has a beginning and an end. An even tone stays below it. */
const QUIET = 0.11;
/** How fast it gets used to a level, and how fast it forgets a loud moment, in decibels a second. */
const [USED_S, FORGETS] = [2.6, 1.6];
/** The least range it listens to. In a smaller one noise would look like music. */
const LEAST_DB = 9;
/** Below the first of these a voice is silent, and this much above it it counts in full. */
const [SILENCE_DB, HEARD_DB] = [-78, 18];
/** Nothing is quieter than this. Without it one silent moment would be minus infinity, and stay in every mean. */
const FLOOR = 1e-12;
/** No song is quieter than this, or its noise would count as music. */
const QUIETEST_SONG_DB = -45;
/** So much quieter than its loudest passage, a song hardly moves the leg. */
const CALM_DB = 16;
/** What a calm passage still does, against the loudest one. */
const CALM = 0.35;
/** A drop is loud at once. A break becomes calm this fast, in decibels a second, so that no rest between two beats does. */
const CALMS = 7;

const nearer = (dtS: number, inS: number) => 1 - Math.exp(-dtS / inS);

/** Listens to one song, and gets used to how loud each of its voices is. */
export class Ear {
  /** How long it has listened. */
  private heardS = 0;
  private readonly usualDb = new Float64Array(VOICE_COUNT);
  private readonly peakDb = new Float64Array(VOICE_COUNT);
  private readonly level = new Float64Array(VOICE_COUNT);
  private readonly bored = new Float64Array(VOICE_COUNT);
  /** The voices, and then how loud the passage is. */
  private readonly now = new Float64Array(VOICE_COUNT + 1);
  private readonly before = new Float64Array(VOICE_COUNT + 1);
  private readonly memory = new Memory(VOICE_COUNT + 1, STEPS);
  private loudDb = -90;
  private loudestDb = QUIETEST_SONG_DB;

  /** `powers` has one for each band, or is null while there is no sound. */
  hear(powers: ArrayLike<number> | null, dtS: number): void {
    if (dtS <= 0) return;
    this.before.set(this.now);
    this.feelLoudness(powers, dtS);
    VOICES.forEach(([from, to, fadeS], voice) => {
      let power = FLOOR;
      if (powers) for (let band = from; band <= to; band++) power += powers[band]!;
      this.now[voice] = this.excitement(voice, powerToDb(power), fadeS, dtS);
    });
    // Otherwise each song would begin as a calm one.
    if (!this.heardS) this.memory.fill(THRILL, (this.before[THRILL] = this.now[THRILL]!));
    this.heardS += dtS;
    this.memory.pass(this.before, this.now, dtS);
  }

  /** How strong a voice was, so many seconds ago. */
  ago(voice: number, seconds: number): number {
    return this.memory.ago(voice, seconds);
  }
  /** How loud the passage was then: from 0 in a calm one to 1 where the song is at its loudest. */
  thrillAgo(seconds: number): number {
    return this.memory.ago(THRILL, seconds);
  }

  private feelLoudness(powers: ArrayLike<number> | null, dtS: number): void {
    let all = FLOOR;
    if (powers) for (let band = 0; band < powers.length; band++) all += powers[band]!;
    this.loudDb = Math.max(powerToDb(all), this.loudDb - CALMS * dtS);
    this.loudestDb = Math.max(this.loudDb, this.loudestDb - 0.25 * dtS, QUIETEST_SONG_DB);
    this.now[THRILL] = asShare(1 + (this.loudDb - this.loudestDb) / CALM_DB) ** 2;
  }

  private excitement(voice: number, db: number, fadeS: number, dtS: number): number {
    const { usualDb, peakDb, level, bored } = this;
    // It learns fast in the first seconds of a song.
    const early = Math.min(1, Math.max(0.08, this.heardS / 1.5));
    if (!this.heardS) usualDb[voice] = Math.max(-70, db - 6);
    usualDb[voice]! += (Math.max(-75, db) - usualDb[voice]!) * nearer(dtS, USED_S * early);
    const usual = usualDb[voice]!;
    const kept = this.heardS ? peakDb[voice]! - FORGETS * dtS : db;
    const peak = (peakDb[voice] = Math.max(db, kept, usual + LEAST_DB));
    const [from, to] = [usual - 2.5, peak - 1.5];
    const aim = asShare((db - from) / (to - from)) * asShare((db - SILENCE_DB) / HEARD_DB);
    level[voice]! += (aim - level[voice]!) * nearer(dtS, aim > level[voice]! ? RISE_S : fadeS);
    bored[voice]! += (level[voice]! - bored[voice]!) * nearer(dtS, BORED_S);
    const stands = Math.min(1, LOUDER * Math.max(0, level[voice]! - BORED * bored[voice]!));
    const pulse = Math.max(0, stands - QUIET) / (1 - QUIET);
    return Math.min(1, pulse * (1.35 - 0.3 * pulse)) * partWay(CALM, 1, this.now[THRILL]!);
  }
}

/** Listens to the song that plays, and to the one that comes in. */
export class Hearing {
  private live: { readonly id: string; readonly ear: Ear } | null = null;
  private next: { readonly id: string; readonly ear: Ear } | null = null;
  private lagS = 0;

  /** `lagS` is how much later it leaves the speakers. */
  listen(live: Heard | null, next: Heard | null, lagS: number, dtS: number): void {
    const known = [this.live, this.next];
    const earFor = (song: Heard | null) =>
      song && (known.find((one) => one?.id === song.id) ?? { id: song.id, ear: new Ear() });
    [this.live, this.next] = [earFor(live), earFor(next)];
    this.live?.ear.hear(live!.powers, dtS);
    this.next?.ear.hear(next!.powers, dtS);
    this.lagS = Math.min(LONGEST_LAG_S, Math.max(0, lagS));
  }

  /** How strong a voice was `agoS` before what is heard now, for a cable that has gone over to the next song by `crossed`. */
  level(voice: number, agoS: number, crossed: number): number {
    const { live, next, lagS } = this;
    const from = live && crossed < 1 ? live.ear.ago(voice, agoS + lagS) : 0;
    const to = next && crossed > 0 ? next.ear.ago(voice, agoS + lagS) : 0;
    return next ? partWay(from, to, crossed) : from;
  }

  /** How loud the passage is that is heard now, against the loudest one of the song: from 0 to 1. */
  thrill(crossed: number): number {
    const { live, next, lagS } = this;
    const from = live?.ear.thrillAgo(lagS) ?? 0;
    return next ? partWay(from, next.ear.thrillAgo(lagS), crossed) : from;
  }
}
