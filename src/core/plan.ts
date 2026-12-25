import type { DeckId, Segment } from './deck.ts';
import type { Instrument } from './dsp/kit.ts';
import type { Genre } from './genre.ts';

/** How a lane travels from the previous point to this one. `cosine` and `sine` keep equal power. */
export type Curve = 'step' | 'linear' | 'exponential' | 'cosine' | 'sine';
export type Point = readonly [beat: number, value: number, curve: Curve];

/**
 * The controls of one deck strip. `fader` is a gain, `low`, `mid` and `high` are dB, `hpf` is Hz,
 * `flDepth` and `flFb` go from 0 to 1, `roll` is the length of the repeated slice in beats (0 is off)
 * and `brake` goes from 0, full speed, to 1, stopped.
 *
 * The last five are the echo. `lowEcho`, `midEcho` and `highEcho` say how much of each band goes into it, from
 * 0 to 1, taken before the band's own control and the fader. So a band can be closed and go on in its repeats,
 * and they ring out after the track is gone. `echoFb` is how much of every repeat repeats again,
 * and `echoOut` how much of them is heard.
 */
export type Lane =
  | 'fader'
  | 'low'
  | 'mid'
  | 'high'
  | 'hpf'
  | 'flDepth'
  | 'flFb'
  | 'roll'
  | 'brake'
  | 'lowEcho'
  | 'midEcho'
  | 'highEcho'
  | 'echoFb'
  | 'echoOut';
export type Lanes = Partial<Record<Lane, readonly Point[]>>;

/** Both tracks together, beat on beat. */
export type OverlapStyle = 'blend' | 'relay' | 'echo' | 'sweep' | 'glitch';
/** What needs room in both tracks. In a bridge a band of our own plays between them, and they are never heard together. */
export type MixStyle = OverlapStyle | 'bridge';
/** One track after the other, for beats that cannot overlap. */
export type CutStyle = 'brakeCut' | 'echoCut';
/** For a track whose beat we do not trust. */
export type FadeStyle = 'safeFade' | 'echoFade' | 'sinkFade';
export type PlanStyle = MixStyle | CutStyle | FadeStyle | 'dropCut';

/** A transition as pure data. Lanes that are not listed stay neutral. */
export interface Plan {
  readonly style: PlanStyle;
  /** Length. A beat is one of the live track's, except in a fade, where it is one second. */
  readonly beats: number;
  /** Both tracks are heard together, beat on beat. */
  readonly beatMatched: boolean;
  readonly outgoing: Lanes;
  readonly incoming: Lanes;
  /** What our own band plays between the two songs. */
  readonly drums?: DrumPart;
}

/** What the band can do at the same time. Like the columns of a launchpad: one pad of each sounds at most. */
export type Column = 'drums' | 'hats' | 'bass' | 'chords' | 'lead' | 'perc' | 'fill';

/** The ways in which the band goes through its pads. */
export const ROUTINES = ['swap', 'climb', 'talk', 'circle', 'chop', 'hinge', 'hush'] as const;
export type Routine = (typeof ROUTINES)[number];

/** Drums, bass, chords and tune of our own. The lanes are those of a strip like the one that each deck has. */
export interface DrumPart {
  /** From and to which beat no song is heard. */
  readonly aloneBeats: readonly [number, number];
  /** In order of time. At most 800. */
  readonly hits: readonly Hit[];
  readonly lanes: Lanes;
  /** Which way through the pads this is. Remembered, so that it does not come back too soon. */
  readonly routine: Routine;
  /** Which pads are lit, for tests and for a screen that wants to show them. The sound does not read it. */
  readonly lit: readonly LitPad[];
}

export interface LitPad {
  readonly column: Column;
  readonly genre: Genre;
  /**
   * 1 to 3 as in `PADS`. In `lead` the number of the hook, which is one of the other genre while this one answers it. In
   * `fill` 1 is the fill, 2 a roll or stutter and 3 the pickup. 4 in `perc` is the pulse.
   */
  readonly row: number;
  /** Beats of the plan. */
  readonly from: number;
  readonly to: number;
}

export interface Hit {
  readonly drum: Instrument;
  /** Whose recordings it is from. A guest of the other genre keeps its own. */
  readonly kit: Genre;
  /** Beat of the plan. For `swell` the beat of its loudest moment, not of its start. */
  readonly beat: number;
  /** A full stroke of the computed voice is 1. The recordings are matched to it. */
  readonly gain: number;
  /** Played softly, not only turned down: other recordings. */
  readonly isSoft?: true;
  /** Which recording, modulo how many there are. */
  readonly take: number;
  /** How far the hand is off the beat, in seconds. Missing is 0. */
  readonly lateS?: number;
  /**
   * For everything with a pitch. A chord is several hits, except for the guitars, whose recordings hold the whole power
   * chord.
   */
  readonly note?: { readonly hz: number; readonly beats: number };
}

/** A plan with its place in time. Sent whole, so that nothing has to be on time afterwards. */
export interface Mix {
  readonly plan: Plan;
  /** T0, a downbeat of the live track. */
  readonly startS: number;
  /** T1, where the incoming track stands alone. */
  readonly endS: number;
  /**
   * Audio time of every beat of the plan, first and last included. People do not play them evenly, and a
   * bridge moves from one tempo to another; between two of them time runs evenly.
   */
  readonly beatTimesS: readonly number[];
  /** Seconds between two repeats of the echo. */
  readonly echoS: number;
  readonly outgoing: DeckId;
  readonly incoming: DeckStart;
}

/** Everything a deck needs to start playing. */
export interface DeckStart {
  readonly deck: DeckId;
  readonly trimDb: number;
  /** Tempo at rate 1, for effects that follow the beat. */
  readonly bpm: number;
  /** The first one starts the deck. Each later one changes the tempo without moving the playhead. */
  readonly segments: readonly Segment[];
}

/** Where the bands of the isolator meet. */
export const LOW_MID_HZ = 250;
export const MID_HIGH_HZ = 2500;
/** An isolator band at or below this many dB is closed completely: gain 0. */
export const KILL_DB = -60;
/** The high-pass at rest. */
export const HPF_OFF_HZ = 20;

export const NEUTRAL: Readonly<Record<Lane, number>> = {
  fader: 1,
  low: 0,
  mid: 0,
  high: 0,
  hpf: HPF_OFF_HZ,
  flDepth: 0,
  flFb: 0,
  roll: 0,
  brake: 0,
  lowEcho: 0,
  midEcho: 0,
  highEcho: 0,
  echoFb: 0,
  echoOut: 1,
};

/** Value of a lane at a beat of the plan. */
export function laneAt(
  plan: Plan,
  side: 'outgoing' | 'incoming',
  lane: Lane,
  beat: number,
): number {
  return valueAtBeat(plan[side][lane] ?? [], beat, NEUTRAL[lane]);
}

/** Value at a beat of points in beat order. Before the first one it is `before`. */
export function valueAtBeat(points: readonly Point[], beat: number, before: number): number {
  const next = points.findIndex(([at]) => at > beat);
  const from = points.at(next === -1 ? -1 : next - 1);
  // Before the first point `next` is 0, which wraps round to the last one.
  if (!from || next === 0) return before;
  const to = points[next];
  if (!to) return from[1];
  return interpolate(from, to, (beat - from[0]) / (to[0] - from[0]));
}

function interpolate([, start]: Point, [, end, curve]: Point, progress: number): number {
  switch (curve) {
    case 'step':
      return start;
    case 'linear':
      return start + (end - start) * progress;
    case 'exponential':
      return start * (end / start) ** progress;
    case 'cosine':
      return end + (start - end) * Math.cos((progress * Math.PI) / 2);
    case 'sine':
      return start + (end - start) * Math.sin((progress * Math.PI) / 2);
  }
}
