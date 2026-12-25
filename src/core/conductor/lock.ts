import { planMix, type LoadedTrack, type MixRequest } from '../transition.ts';
import { tasteFor } from '../style.ts';
import { cutBuild } from './cut-build.ts';
import { playing, type Cruising, type Holding, type Step } from './state.ts';

/** Mixes that are remembered, so that a style does not come back too soon, and as many routines of the band. */
const REMEMBERED = 2;

/** Sends the whole mix. From here on nothing the listener presses can change it. */
export function lockMix(
  state: Cruising | Holding,
  next: LoadedTrack,
  request: Omit<MixRequest, 'taste'> & Partial<Pick<MixRequest, 'taste'>>,
): Step {
  const taste = request.taste ?? tasteFor(state, state.live.analysis, next.analysis);
  const { mix, arriving } = planMix(state.live, next, { ...request, taste });
  const { style, drums } = mix.plan;
  // In a bridge the band changes the tempo as soon as the live track is gone.
  const leadsUntilS = drums ? mix.beatTimesS[drums.aloneBeats[0]]! : mix.endS;
  const [build, endBuild] = cutBuild(state.build, leadsUntilS);
  const played = [style, ...state.played].slice(0, REMEMBERED);
  const routines = drums ? [drums.routine, ...state.routines].slice(0, REMEMBERED) : state.routines;
  return [
    {
      ...{ ...playing(state), phase: 'PHASE_LOCKING', mix, arriving, mixRequested: false, build },
      ...{ played, routines, seed: state.seed + 1 },
    },
    [{ type: 'mix', mix }, ...endBuild],
  ];
}
