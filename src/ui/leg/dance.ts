// What the music does to the leg: waves in its cables, a foot that taps, a slow turn.
import { asShare, partWay, smoothStep } from '../../core/lib/share.ts';
import { positionInBar, type BarBeat } from './beat-clock.ts';

/** Each song has a wave of its own, so that everybody sees how a mix goes from one to the other. */
export interface Wave {
  /** How many crests are on the leg at a time. */
  readonly crests: number;
  /** How the crests wind around the leg, in turns. */
  readonly winds: number;
}

/** The same song always gets the same wave. */
export function waveOf(trackId: string): Wave {
  let hash = 7;
  for (const letter of trackId) hash = (hash * 31 + letter.charCodeAt(0)) % 9973;
  // Against the winding of the strands the cables would bunch at the knee, so all waves go with it.
  return { crests: 1.6 + ((hash % 97) / 96) * 1.1, winds: 0.4 + ((hash % 89) / 88) * 0.8 };
}

export const FULL_TURN = 2 * Math.PI;
/** The first beat of a bar, against the others. */
const strike = (beat: number) => (beat === 0 ? 1 : 0.45);
/** What is left of the wave just before the next beat. */
const REST = 0.28;
/** A beat strikes the thigh first. The foot feels it this much of a beat later. */
export const DELAY = 0.3;
/** The wave swells in this much of a beat before each beat, so that it is full when the beat is heard. */
const SWELL = 0.12;

/** How strong the wave is, from 0 to 1. Fullest on each beat, and most of all on the first of a bar. */
export function strengthAt(place: BarBeat): number {
  const { beat, share, beatsPerBar } = positionInBar(place);
  const falling = (from: number) => REST + (from - REST) * Math.exp(-2.6 * share);
  const [now, next] = [falling(strike(beat)), strike((beat + 1) % beatsPerBar)];
  return partWay(now, next, smoothStep(1 - SWELL, 1, share));
}

/** How far the toes are off the floor, from 0 to 1. They land on each beat, from higher before a new bar. */
export function liftAt(place: BarBeat): number {
  const { beat, share, beatsPerBar } = positionInBar(place);
  const height = strike((beat + 1) % beatsPerBar);
  // Up without haste, down like a stamp.
  const [up, down] = [smoothStep(0.12, 0.62, share), 1 - asShare((share - 0.78) / 0.22) ** 2];
  return height * up * down;
}

/**
 * How far a foot that hangs in the air has come up, from 0 to 1. It is down on each beat, and goes there and back without
 * haste: at the top and at the bottom it stands still for a moment. Before a new bar it comes from higher.
 */
export function nodAt(place: BarBeat): number {
  const { beat, share, beatsPerBar } = positionInBar(place);
  return partWay(LOW_NOD, 1, strike((beat + 1) % beatsPerBar)) * Math.sin(Math.PI * share) ** 2;
}
/** How much of the highest nod is left of one that no strike follows. */
const LOW_NOD = 0.45;
/** How far it has swung to one side, from -1 to 1. There and back in a bar. */
export function rollAt({ beat, beatsPerBar }: BarBeat): number {
  return Math.sin((FULL_TURN * beat) / beatsPerBar);
}

/** A push out of the leg and around it. Both go from -1 to 1. */
export type Push = readonly [out: number, around: number];

/**
 * The wave of one song at one moment, for a cable at `round` (in turns from the front of the leg) and a
 * place `along` it (0 is the thigh, 1 the toes). `prepare` works out what all cables share.
 */
export interface Ripple {
  readonly prepare: (places: readonly number[]) => (round: number) => (place: number) => Push;
}

/** How far the leg turns to each side, in degrees. */
export const TURN = 20;

/** What the leg does at one moment. */
export interface Movement {
  /** Around its own line, in degrees. */
  readonly turn: number;
  /** How far the toes are off the floor, from 0 to 1. */
  readonly lift: number;
  /**
   * For feet that move softly: how far the free one has come up, and the one below it, which takes twice as long, from 0
   * to 1, and how far both have swung to the side, from -1 to 1.
   */
  readonly nod: number;
  readonly slowNod: number;
  readonly roll: number;
  /** The wave of the song that plays, and of the one that comes in. */
  readonly live: Ripple | null;
  readonly next: Ripple | null;
  /** How much of the mix is over, from 0 to 1, and the id of the song that comes in, as each mix has its own. */
  readonly mixed: number;
  readonly mix: string | null;
  /** From 0, at rest, to 1 while music plays. */
  readonly energy: number;
}

/** Nothing plays, or somebody asked for less movement. */
export const STILL: Movement = {
  ...{ turn: 0, lift: 0, nod: 0, slowNod: 0, roll: 0 },
  ...{ live: null, next: null, mixed: 0, mix: null, energy: 0 },
};

/**
 * Crests that have run down the leg `phase` times. A cable goes round a small circle, as water does under
 * a wave, so that it shows from every side.
 */
export function rippleOf(
  { crests, winds }: Wave,
  phase: number,
  strengthAlong: (along: number) => number,
): Ripple {
  return {
    prepare(places) {
      const pushes = places.map((along): Push => {
        const [strength, angle] = [strengthAlong(along), FULL_TURN * (crests * along - phase)];
        return [strength * Math.sin(angle), strength * Math.cos(angle)];
      });
      return (round) => {
        const angle = FULL_TURN * winds * round;
        const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
        return (place) => {
          const [out, around] = pushes[place]!;
          return [out * cos + around * sin, around * cos - out * sin];
        };
      };
    },
  };
}
