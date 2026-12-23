import { planMix, type LoadedTrack, type MixRequest } from '../transition.ts';
import { cutBuild } from './cut-build.ts';
import { playing, type Cruising, type Holding, type Step } from './state.ts';

/** Sends the whole mix. From here on nothing the listener presses can change it. */
export function lockMix(
  state: Cruising | Holding,
  next: LoadedTrack,
  request: Omit<MixRequest, 'preset'>,
): Step {
  const { mix, arriving } = planMix(state.live, next, { ...request, preset: state.preset });
  const [build, endBuild] = cutBuild(state.build, mix.endS);
  return [
    { ...playing(state), phase: 'PHASE_LOCKING', mix, arriving, mixRequested: false, build },
    [{ type: 'mix', mix }, ...endBuild],
  ];
}
