import { indexOfValue } from '../lib/series.ts';
import { laneAt, type Mix } from '../plan.ts';

/** So long a deck fades out. */
const FADE_S = 2;
/** A fader above this is heard well. */
const HEARD = 0.5;

/**
 * Whether both songs of a mix could fade out from now on, without a hole before the fade is over: the faders go on as
 * planned, so a song that would stop anyway leaves nothing to fade. After the mix the second song plays alone, so this
 * never stays false.
 */
export function canFade({ plan, startS, endS, beatTimesS }: Mix, nowS: number): boolean {
  if (plan.drums) return false;
  const isHeard = (side: 'outgoing' | 'incoming') => (atS: number) => {
    if (atS < startS) return side === 'outgoing';
    if (atS >= endS) return side === 'incoming';
    return laneAt(plan, side, 'fader', indexOfValue(beatTimesS, atS)) >= HEARD;
  };
  return (['outgoing', 'incoming'] as const).some((side) =>
    [nowS, nowS + FADE_S].every(isHeard(side)),
  );
}
