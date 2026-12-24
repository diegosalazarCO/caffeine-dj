import { automaticBar, timeOfBar, timeOfBeat } from '../deck.ts';
import { PHRASE_BARS } from '../grid.ts';
import { seededRandom } from '../lib/random.ts';
import { chooseTouch } from '../touches.ts';
import { hasClearBeat } from '../track.ts';
import { echoS } from '../transition.ts';
import { EFFECT_LEAD_S, type Cruising, type Step } from './state.ts';

/** Bars between two touches of one song. More often, it would be about the DJ and not about the song. */
const REST_BARS = 16;

/**
 * Leads into the next chorus of the song that plays, or whatever else makes it fuller there. Only on `auto`: whoever
 * chose a style gets that and nothing more. Lifts lie on lines, and a touch and the bar in which it is sent are shorter
 * than a line, so Mix Next never waits for one.
 */
export function touchUp(state: Cruising, nowS: number): Step | null {
  const { live, preset, maxSoloBars, build, touched, mixRequested } = state;
  const { analysis, entryBar } = live;
  if (preset !== 'auto' || build || mixRequested || !hasClearBeat(analysis)) return null;
  const from = Math.max(entryBar + PHRASE_BARS, touched ? touched.bar + REST_BARS : 0);
  const to = automaticBar(live, 16, maxSoloBars) - PHRASE_BARS;
  const { liftBars, dropBar } = analysis.cues ?? {};
  // The cues of the demo were set by ear, and name only its best moment.
  const lifts = liftBars ?? (dropBar === undefined ? [] : [dropBar]);
  const bar = lifts.find((lift) => lift >= from && lift <= to && timeOfBar(live, lift) > nowS);
  if (bar === undefined) return null;

  const { beatsPerBar } = analysis.grid;
  const touch = chooseTouch(analysis, state.lastTouch, seededRandom(state.seed + bar));
  const first = bar * beatsPerBar - touch.beats;
  const startS = timeOfBeat(live, first);
  // A bar ahead is early enough for a late timer. If even that was missed, the song goes on as it is.
  if (nowS < timeOfBeat(live, first - beatsPerBar) || startS < nowS + EFFECT_LEAD_S) return null;
  const beatTimesS = Array.from({ length: touch.beats + 1 }, (_, i) => timeOfBeat(live, first + i));
  return [
    { ...state, touched: { bar, endS: beatTimesS.at(-1)! }, lastTouch: touch.style },
    [{ type: 'touch', deck: live.id, touch, beatTimesS, echoS: echoS(live, startS) }],
  ];
}
