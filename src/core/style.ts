import { usableCue } from './grid.ts';
import { keysClash } from './key.ts';
import { drawnInTurn, seededRandom } from './lib/random.ts';
import type { CutStyle, FadeStyle, OverlapStyle, PlanStyle } from './plan.ts';
import type { TrackAnalysis } from './track.ts';

/** The listener's choice of style. `auto` leaves it to the DJ. */
export type Preset = 'auto' | OverlapStyle;

/** What the choice of a style depends on, apart from the songs. */
export interface Habits {
  readonly preset: Preset;
  /** Another one for every mix, so that the same set can be played again. */
  readonly seed: number;
  /** The styles of the last mixes, the latest first. */
  readonly played: readonly PlanStyle[];
}

/** What to do with a pair of songs. */
export interface Taste {
  /** Best first. The first one for which there is room is played. */
  readonly overlaps: readonly OverlapStyle[];
  /** When the songs cannot overlap. */
  readonly cut: CutStyle;
  /** When there is no beat to trust. */
  readonly fade: FadeStyle;
}

interface Pair {
  /** Their keys sound sour together. */
  readonly clash: boolean;
  /** The next song has a moment that a build-up can lead to. */
  readonly drops: boolean;
  /** One of them is too gentle for a trick. */
  readonly calm: boolean;
}

/** How well each style suits two songs. 1 is well. */
const FIT: Readonly<Record<OverlapStyle, (pair: Pair) => number>> = {
  // The only one in which both melodies are heard together for long.
  blend: ({ clash }) => (clash ? 0.3 : 1),
  relay: () => 1,
  echo: ({ drops }) => (drops ? 1 : 0.5),
  // Without a drop at the end, a build-up promises something that never comes.
  sweep: ({ drops }) => (drops ? 1 : 0.3),
  glitch: ({ drops, calm }) => (calm ? 0.1 : drops ? 1 : 0.3),
};
const CUTS: readonly CutStyle[] = ['brakeCut', 'echoCut'];
const FADES: readonly FadeStyle[] = ['safeFade', 'echoFade', 'sinkFade'];

/** What is left of the chances of a style that was heard two mixes ago. The one before has none. */
const HEARD_LATELY = 0.4;
/** A fifth of the owner's library is below. */
const CALM_ENERGY = 0.5;

/** Whether a song is too gentle for rolls. Unknown without the Mac's ears, and then it is not. */
export function isCalm({ sound }: Pick<TrackAnalysis, 'sound'>): boolean {
  return sound !== undefined && sound.energy < CALM_ENERGY;
}

/**
 * Which style comes next. On `auto` it is drawn by how well it suits the two songs, and never the same twice in a row
 * while another one fits. The same habits and songs always give the same answer.
 */
export function tasteFor(
  { preset, seed, played }: Habits,
  live: TrackAnalysis,
  next: TrackAnalysis,
): Taste {
  if (preset === 'echo') return { overlaps: [preset], cut: 'echoCut', fade: 'echoFade' };
  if (preset !== 'auto') return { overlaps: [preset], cut: 'brakeCut', fade: 'safeFade' };
  const pair: Pair = {
    clash: keysClash(live.key, next.key),
    drops: usableCue(next, 'dropBar') !== undefined,
    calm: isCalm(live) || isCalm(next),
  };
  const random = seededRandom(seed);
  const draw = <Style extends PlanStyle>(
    styles: readonly Style[],
    fit: (style: Style) => number = () => 1,
  ) => drawnInTurn(styles, (style) => fit(style) * freshness(style, played), random);
  return {
    overlaps: draw(Object.keys(FIT) as OverlapStyle[], (style) => FIT[style](pair)),
    cut: draw(CUTS)[0]!,
    fade: draw(FADES)[0]!,
  };
}

function freshness(style: PlanStyle, [last, before]: readonly PlanStyle[]): number {
  if (style === last) return 0;
  return style === before ? HEARD_LATELY : 1;
}
