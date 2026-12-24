import {
  automaticBar,
  finalBar,
  lastSegment,
  nextLine,
  sourceAt,
  timeOfBar,
  type BarLine,
  type Deck,
} from '../deck.ts';
import { PHRASE_BARS, wholeBars } from '../grid.ts';
import { tasteFor } from '../style.ts';
import { glideHome } from '../tempo.ts';
import { automaticMixBars, bridgeHandover, handover, hasRoomFor } from '../transition.ts';
import { startHold } from './hold.ts';
import { lockMix } from './lock.ts';
import { COMMIT_BARS, LEAD_S, MIN_LEAD_S, type Cruising, type Step } from './state.ts';
import { touchUp } from './touch.ts';

/** With this long to go before the mix and no next track, the last phrase starts to repeat. */
const HOLD_BEFORE_S = 2;
/** After a mix its tempo stays for this many bars before it glides home. */
const GLIDE_AFTER_BARS = 4;

/** One live track, one on its way: decides whether anything has to happen now. */
export function cruise(state: Cruising, nowS: number): Step {
  return (
    waitForDrop(state, nowS) ??
    mixOnRequest(state, nowS) ??
    mixOnSchedule(state, nowS) ??
    holdWhenLate(state, nowS) ??
    touchUp(state, nowS) ??
    glide(state, nowS) ?? [state, []]
  );
}

/**
 * Build is held with Mix Next pending, so the cut comes when the listener lets go. When Build is about
 * to end by itself, that counts as letting go.
 */
function waitForDrop(state: Cruising, nowS: number): Step | null {
  const { live, next, build } = state;
  if (!state.mixRequested || next.status !== 'ready' || !build || build.released) return null;
  const line = nextLine(live, build.endS, 1);
  if (line.bar >= wholeBars(live.analysis)) return null;
  const due = nowS >= timeOfBar(live, line.bar - 1) && nowS <= line.timeS - MIN_LEAD_S;
  return due ? lockMix(state, next, { line, maxBars: 8, drop: true }) : [state, []];
}

function mixOnRequest(state: Cruising, nowS: number): Step | null {
  const { live, next } = state;
  if (!state.mixRequested || next.status !== 'ready') return null;
  const line = nextLine(live, earliestLineS(state, nowS), COMMIT_BARS);
  return line.bar < wholeBars(live.analysis) ? lockMix(state, next, { line, maxBars: 8 }) : null;
}

function mixOnSchedule(state: Cruising, nowS: number): Step | null {
  const { live, next, maxSoloBars, leaving } = state;
  if (next.status !== 'ready') return null;
  const taste = tasteFor(state, live.analysis, next.analysis);
  const limits = { leaving, maxSoloBars };
  const moments = taste.mixes.map((style) => {
    const maxBars = automaticMixBars(style, live.analysis, next.analysis);
    const bar =
      style === 'bridge'
        ? finalBar(live, { ...limits, ...bridgeHandover(live) })
        : automaticBar(live, maxBars, maxSoloBars);
    return { style, maxBars, bar };
  });
  // Whether two songs fit takes too long to ask all the time.
  if (moments.every(({ bar }) => nowS < timeOfBar(live, bar - COMMIT_BARS))) return null;
  for (const { style, maxBars, bar } of moments) {
    const due = dueLine(state, bar, nowS);
    const line = due ?? { bar, timeS: timeOfBar(live, bar) };
    if (!hasRoomFor(live, next, { line, maxBars }, style)) continue;
    // Its time will come, even if that of another one is now.
    if (!due) return null;
    return lockMix(state, next, { line, maxBars, taste: { ...taste, mixes: [style] } });
  }

  // Nothing has to fit under the next track, so this one may play on.
  const lastBar = finalBar(live, { ...limits, ...handover(live, next, taste) });
  const lastLine = dueLine(state, lastBar, nowS);
  if (!lastLine) return null;
  // The music is over, because the page was frozen. Anything is better than silence.
  const drop = lastLine.bar >= wholeBars(live.analysis);
  return lockMix(state, next, { line: lastLine, maxBars: 8, taste, drop });
}

/** A planned bar once it is close enough to send its mix, or the first good line after a missed one. */
function dueLine(state: Cruising, bar: number, nowS: number): BarLine | null {
  const { live } = state;
  if (nowS < timeOfBar(live, bar - COMMIT_BARS)) return null;
  const earliestS = earliestLineS(state, nowS);
  const timeS = timeOfBar(live, bar);
  return timeS >= earliestS ? { bar, timeS } : lateLine(live, earliestS);
}

/** The next track missed its moment: the next 4-bar line if a full mix still fits, else any bar. */
function lateLine(live: Deck, earliestS: number): BarLine {
  const line = nextLine(live, earliestS, COMMIT_BARS);
  const fits = line.bar + PHRASE_BARS <= wholeBars(live.analysis);
  return fits ? line : nextLine(live, earliestS, 1);
}

/** Loops only where the music really runs out. Passing the demo's solo limit is no reason to. */
function holdWhenLate(state: Cruising, nowS: number): Step | null {
  const { live, next } = state;
  if (next.status === 'ready') return null;
  // However late the next track is, it comes in with a short mix.
  const planned = automaticBar(live, 8, Infinity);
  const ahead = planned > live.entryBar && timeOfBar(live, planned) >= nowS + MIN_LEAD_S;
  const endBar = ahead ? planned : Math.max(1, wholeBars(live.analysis));
  return nowS < timeOfBar(live, endBar) - HOLD_BEFORE_S ? null : startHold(state, endBar, nowS);
}

/** One small step towards the track's own tempo, queued for the next downbeat. */
function glide(state: Cruising, nowS: number): Step | null {
  const { live, preset, maxSoloBars, build, touched } = state;
  const { rate, atS } = lastSegment(live);
  // An effect keeps the tempo it started with, so the music under it may not move.
  if (rate === 1 || atS > nowS || build || (touched && nowS < touched.endS)) return null;
  const mixBar = automaticBar(live, automaticMixBars(preset, live.analysis), maxSoloBars);
  if (nowS >= timeOfBar(live, mixBar - COMMIT_BARS)) return null;
  const heldUntilS = timeOfBar(live, live.entryBar + GLIDE_AFTER_BARS);
  const line = nextLine(live, Math.max(nowS + MIN_LEAD_S, heldUntilS), 1);
  // Only one change is queued at a time, a bar ahead at most.
  if (nowS < timeOfBar(live, line.bar - 1) - MIN_LEAD_S) return null;
  const segment = {
    atS: line.timeS,
    sourceS: sourceAt(live, line.timeS),
    rate: glideHome(rate),
  };
  return [
    { ...state, live: { ...live, segments: [lastSegment(live), segment] } },
    [{ type: 'changeTempo', deck: live.id, segment }],
  ];
}

/** A touch is let go before a mix begins, because both move the same controls. */
function earliestLineS({ live, touched }: Cruising, nowS: number): number {
  return Math.max(nowS + LEAD_S, lastSegment(live).atS, touched?.endS ?? 0);
}
