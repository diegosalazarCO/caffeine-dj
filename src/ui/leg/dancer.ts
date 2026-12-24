import { asShare, partWay } from '../../core/lib/share.ts';
import type { DeckView, MixView, SessionView } from '../../app/view.ts';
import { beatNow, lookAgain, type BarBeat, type BeatClock } from './beat-clock.ts';
import {
  DELAY,
  FULL_TURN,
  liftAt,
  nodAt,
  rippleOf,
  rollAt,
  strengthAt,
  TURN,
  waveOf,
  type Movement,
  type Wave,
} from './dance.ts';

/** What it has to know of the session. */
export type Look = Pick<SessionView, 'phase' | 'live' | 'next' | 'mix'>;

/** A song that the leg moves to. */
interface Partner {
  readonly id: string;
  readonly wave: Wave;
  /** In crests. A song comes in half a crest away from the one that plays, so that a mix can be seen. */
  readonly shift: number;
  readonly beatsPerBar: number;
  /** A soft foot moves once in so many beats. */
  readonly stride: number;
  /** Null for a song without a clear beat. */
  readonly clock: BeatClock | null;
}

/** A song without a clear beat: one slow wave in this time, half as strong as a first beat. */
const CALM_MS = 5200;
const CALM = 0.5;
/** In a faster song than this, in beats a minute, a foot could only twitch with each beat. So it takes two for each step. */
const FAST_BPM = 132;
/** The leg has turned to both sides and is back after so many beats or milliseconds. */
export const TURN_BEATS = 32;
const CALM_TURN_MS = 32_000;
/** How long it takes to start, and to come to rest. */
const [WAKE_MS, REST_MS] = [500, 350];
/** A page that was away for longer goes on from where it was. */
const LONGEST_FRAME_MS = 100;

const FEET_DOWN = { lift: 0, nod: 0, slowNod: 0, roll: 0 };

/** Dances to what the session says ten times a second, for a screen that asks as often as it wants. */
export class Dancer {
  private live: Partner | null = null;
  private next: Partner | null = null;
  /** How much of the mix is over. It runs on between two looks like a beat. */
  private mix: BeatClock | null = null;
  private awake = false;
  /** The sound has stood still, so the clocks are wrong. */
  private stood = false;
  /** Where the song was at the last look. */
  private heardAt: number | null = null;
  /** From 0, at rest, to 1. */
  private energy = 0;
  private turned = 0;
  private calm = 0;
  private lastMs = 0;

  /** False once it stands still, so that nobody has to draw. */
  get moving(): boolean {
    return this.awake || this.energy > 0;
  }

  setAwake(awake: boolean, nowMs: number) {
    if (awake && !this.moving) this.lastMs = nowMs;
    this.awake = awake;
    this.stood ||= !awake;
  }

  look({ phase, live, next, mix }: Look, nowMs: number) {
    const mixing = phase === 'TRANSITIONING' && mix && next;
    // The next song has become the one that plays. Its wave goes on.
    if (this.mix && !mixing) this.live = this.next;
    if (this.stood) this.stopClocks();
    this.live = live && partnerFor(live, this.live, nowMs);
    const apart = 0.5 - (this.live?.shift ?? 0);
    this.next = mixing ? partnerFor(next, this.next, nowMs, apart) : null;
    this.mix = mixing ? followMix(mix, this.mix, nowMs) : null;
    // After a pause a phone may need a moment until the sound really goes on.
    const heardAt = live && (live.beat ?? live.positionS);
    this.stood = heardAt === this.heardAt;
    this.heardAt = heardAt;
  }

  private stopClocks() {
    this.mix = null;
    this.live &&= { ...this.live, clock: null };
    this.next &&= { ...this.next, clock: null };
  }

  /** What the leg does now. Ask once for each frame. The sound that belongs to it is heard `lagMs` later than it is made. */
  movementAt(nowMs: number, lagMs = 0): Movement {
    const passedMs = Math.min(LONGEST_FRAME_MS, Math.max(0, nowMs - this.lastMs));
    this.lastMs = nowMs;
    const change = this.awake ? passedMs / WAKE_MS : -passedMs / REST_MS;
    this.energy = asShare(this.energy + change);
    this.calm += passedMs / CALM_MS;
    const clock = this.live?.clock;
    const turns = clock ? (passedMs * clock.speed) / TURN_BEATS : passedMs / CALM_TURN_MS;
    this.turned = (this.turned + turns * this.energy) % 1;

    const heardMs = nowMs - lagMs;
    const mixed = this.mix ? asShare(beatNow(this.mix, heardMs)) : 0;
    const [live, next] = [this.stepsOf(this.live, heardMs), this.stepsOf(this.next, heardMs)];
    const both = (what: 'lift' | 'nod' | 'slowNod' | 'roll') =>
      this.energy * partWay(live[what], next[what], mixed);
    return {
      turn: TURN * Math.sin(FULL_TURN * this.turned),
      ...{ lift: both('lift'), nod: both('nod'), slowNod: both('slowNod'), roll: both('roll') },
      ...{ live: live.ripple, next: next.ripple, energy: this.energy },
      ...{ mixed, mix: this.next?.id ?? null },
    };
  }

  private stepsOf(partner: Partner | null, nowMs: number) {
    if (!partner || !this.energy) return { ...FEET_DOWN, ripple: null };
    const { wave, shift, clock, beatsPerBar, stride } = partner;
    const { energy, calm } = this;
    if (!clock) {
      const slowly = { beat: calm, beatsPerBar: 2 };
      const [nod, slowNod] = [CALM * nodAt(slowly), CALM * nodAt({ ...slowly, beat: calm / 2 })];
      const ripple = rippleOf(wave, calm + shift, () => energy * CALM);
      return { lift: 0, nod, slowNod, roll: CALM * rollAt(slowly), ripple };
    }
    const beat = beatNow(clock, nowMs);
    const [step, slowStep] = [stride, 2 * stride].map((beats) => ({
      beat: beat / beats,
      beatsPerBar: Math.max(1, Math.ceil(beatsPerBar / beats)),
    })) as [BarBeat, BarBeat];
    const strength = (along: number) =>
      energy * strengthAt({ beat: beat - DELAY * along, beatsPerBar });
    return {
      ...{ lift: liftAt({ beat, beatsPerBar }), nod: nodAt(step), slowNod: nodAt(slowStep) },
      roll: rollAt({ beat: beat / stride, beatsPerBar }),
      ripple: rippleOf(wave, beat + shift, strength),
    };
  }
}

function partnerFor(
  { track, beat, bpm, beatsPerBar }: DeckView,
  before: Partner | null,
  nowMs: number,
  shift = 0,
): Partner {
  const known = before?.id === track.id ? before : null;
  return {
    id: track.id,
    wave: known?.wave ?? waveOf(track.id),
    shift: known?.shift ?? shift,
    beatsPerBar,
    // Once for each song, or the foot would jump where the tempo passes that. In a mix it is still heard at another tempo.
    stride: known?.stride ?? ((track.profile?.grid.bpm ?? bpm ?? 0) > FAST_BPM ? 2 : 1),
    clock: beat === null || bpm === null ? null : lookAgain(known?.clock ?? null, beat, nowMs, bpm),
  };
}

function followMix(
  { share, lengthS }: MixView,
  before: BeatClock | null,
  nowMs: number,
): BeatClock {
  // It may be only a moment long.
  return lookAgain(before, share, nowMs, 60 / Math.max(0.1, lengthS));
}
