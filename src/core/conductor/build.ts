import { lastSegment, nextLine } from '../deck.ts';
import { wholeBars } from '../grid.ts';
import { HPF_OFF_HZ } from '../plan.ts';
import { ROLL_BEATS } from '../plans.ts';
import type { Feel } from '../track.ts';
import { lockMix } from './lock.ts';
import { EFFECT_LEAD_S, MIN_LEAD_S, type BuildPlan, type OnAir, type Step } from './state.ts';
import { nextBeatLine } from './timeline.ts';

/** Four beats at each length of roll. */
const STEP_BEATS = 4;
const BUILD_BEATS = 16;
const BUILD_HPF_HZ = 800;

/** The roll that tightens over 16 beats. `beatTimesS` holds 17 of them. */
export function buildPlan(beatTimesS: readonly number[], endS: number, feel: Feel): BuildPlan {
  return {
    startS: beatTimesS[0]!,
    endS,
    beatTimesS,
    lanes: {
      roll: ROLL_BEATS[feel].map((length, i) => [i * STEP_BEATS, length, 'step']),
      hpf: [
        [0, HPF_OFF_HZ, 'step'],
        [BUILD_BEATS, BUILD_HPF_HZ, 'exponential'],
      ],
    },
  };
}

/**
 * Starts the roll on the next beat. It ends by itself on the first downbeat after 16 beats, or where
 * a running mix ends: an endless 1/8 roll sounds broken, and a lost touch would leave it stuck.
 */
export function startBuild(state: OnAir, nowS: number): Step {
  if (state.build) return [state, []];
  const line = nextBeatLine(state, nowS + EFFECT_LEAD_S, 1);
  const startS = line.timeS;
  const mixEndS = 'mix' in state && startS < state.mix.endS - 1e-6 ? state.mix.endS : Infinity;
  const endS = Math.min(nextBeatLine(state, line.after(BUILD_BEATS), 'bar').timeS, mixEndS);
  const beatTimesS = Array.from({ length: BUILD_BEATS + 1 }, (_, beat) => line.after(beat));
  const build = buildPlan(beatTimesS, endS, line.feel);
  return [{ ...state, build: { startS, endS, released: false } }, [{ type: 'startBuild', build }]];
}

/** Back to the music on the next downbeat, or on to the next track if Mix Next was tapped. */
export function releaseBuild(state: OnAir, nowS: number): Step {
  if (!state.build || state.build.released) return [state, []];
  const build = { ...state.build, released: true };
  if (state.phase === 'CRUISING' && state.mixRequested && state.next.status === 'ready') {
    const earliestS = Math.max(nowS + MIN_LEAD_S, lastSegment(state.live).atS);
    const line = nextLine(state.live, earliestS, 1);
    if (line.bar < wholeBars(state.live.analysis))
      return lockMix({ ...state, build }, state.next, { line, maxBars: 8, drop: true });
  }
  // A quick tap still gives a roll up to the first downbeat after its start.
  const notBeforeS = Math.max(nowS, build.startS) + EFFECT_LEAD_S;
  const downbeat = nextBeatLine(state, notBeforeS, 'bar');
  if (downbeat.timeS >= build.endS) return [{ ...state, build }, []];
  return [
    { ...state, build: { ...build, endS: downbeat.timeS } },
    [{ type: 'endBuild', atS: downbeat.timeS }],
  ];
}
