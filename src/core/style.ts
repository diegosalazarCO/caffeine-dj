import type { BandHabits } from './bridge.ts';
import { genreOf } from './genre.ts';
import { landingBar } from './grid.ts';
import { keysClash } from './key.ts';
import { drawnInTurn, freshness, seededRandom } from './lib/random.ts';
import type { CutStyle, FadeStyle, MixStyle, OverlapStyle, PlanStyle, Routine } from './plan.ts';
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
  /** What our own band played in the last bridges, the latest first. */
  readonly routines: readonly Routine[];
}

/** What to do with a pair of songs. */
export interface Taste {
  /** Best first. The first one for which there is room is played, unless the music would sink in it. */
  readonly mixes: readonly MixStyle[];
  /** Only for when there is no room for any of those: what does not suit the pair, and the style of the last mix. */
  readonly reserve: readonly MixStyle[];
  /** When there is no room for any. */
  readonly cut: CutStyle;
  /** When there is no beat to trust. */
  readonly fade: FadeStyle;
  /** For our own band, if it plays. */
  readonly band: BandHabits;
}

interface Pair {
  /** Their keys sound sour together. */
  readonly clash: boolean;
  /** The next song has a moment that a build-up can lead to. */
  readonly drops: boolean;
  /** One of them is too gentle for a trick. */
  readonly calm: boolean;
  /** They are of two genres, as far as anybody knows. */
  readonly changes: boolean;
  /** Both are parts of remixes. */
  readonly parts: boolean;
}

/** How well each style suits two songs. 1 is well. */
const FIT: Readonly<Record<MixStyle, (pair: Pair) => number>> = {
  // The only one in which both melodies are heard together for long.
  blend: ({ clash }) => (clash ? 0.3 : 1),
  relay: () => 1,
  echo: ({ drops }) => (drops ? 1 : 0.5),
  // Without a drop at the end, a build-up promises something that never comes.
  sweep: ({ drops }) => (drops ? 1 : 0.3),
  glitch: ({ drops, calm }) => (calm ? 0.1 : drops ? 1 : 0.3),
  // Inside one genre there is nowhere to lead to. Then our band only helps where the songs cannot overlap.
  bridge: ({ changes }) => (changes ? BAND_FIT : 0),
};
/** Parts of remixes flow into each other. A trick between them would sound as if something new began. */
const FLOWING: readonly MixStyle[] = ['blend', 'relay'];
const CUTS: readonly CutStyle[] = ['brakeCut', 'echoCut'];
const FADES: readonly FadeStyle[] = ['safeFade', 'echoFade', 'sinkFade'];

/**
 * How much rather our own band leads from one genre to the next than any other style does. A set changes its genre on
 * purpose, about every fourth song, and that is the moment of the band unless there is no room for it.
 */
const BAND_FIT = 8;
/** A fifth of the owner's library is below. */
const CALM_ENERGY = 0.5;

/** Whether a song is too gentle for rolls. Unknown without the Mac's ears, and then it is not. */
export function isCalm({ sound }: Pick<TrackAnalysis, 'sound'>): boolean {
  return sound !== undefined && sound.energy < CALM_ENERGY;
}

/**
 * Which style comes next. On `auto` it is drawn by how well it suits the two songs, and never the same twice in a row
 * while another one fits, except between parts of remixes. The same habits and songs always give the same answer.
 */
export function tasteFor(
  { preset, seed, played, routines }: Habits,
  live: TrackAnalysis,
  next: TrackAnalysis,
): Taste {
  const band = { seed, routines };
  if (preset === 'echo')
    return { mixes: [preset], reserve: [], cut: 'echoCut', fade: 'echoFade', band };
  if (preset !== 'auto')
    return { mixes: [preset], reserve: [], cut: 'brakeCut', fade: 'safeFade', band };
  const pair: Pair = {
    clash: keysClash(live.key, next.key),
    drops: landingBar(next) !== undefined,
    calm: isCalm(live) || isCalm(next),
    changes: isOtherGenre(live, next),
    parts: Boolean(live.isPart && next.isPart),
  };
  // It is what everybody notices most, so our band rests for two mixes, even where songs cannot overlap.
  const styles = (Object.keys(FIT) as MixStyle[]).filter(
    (style) => style !== 'bridge' || !played.includes('bridge'),
  );
  const chanceOf = (style: MixStyle) => {
    if (pair.parts) return FLOWING.includes(style) ? FIT[style](pair) : 0;
    return FIT[style](pair) * freshness(style, played);
  };
  const random = seededRandom(seed);
  const drawn = drawnInTurn(styles, chanceOf, random);
  const draw = <Style extends PlanStyle>(styles: readonly Style[]) =>
    drawnInTurn(styles, (style) => freshness(style, played), random)[0]!;
  return {
    mixes: drawn.filter((style) => chanceOf(style) > 0),
    reserve: drawn.filter((style) => chanceOf(style) === 0),
    cut: draw(CUTS),
    fade: draw(FADES),
    band,
  };
}

function isOtherGenre(live: TrackAnalysis, next: TrackAnalysis): boolean {
  const [from, to] = [genreOf(live), genreOf(next)];
  return from !== null && to !== null && from !== to;
}
