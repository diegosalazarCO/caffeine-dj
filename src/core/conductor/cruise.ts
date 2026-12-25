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
import { genreOf, type Genre } from '../genre.ts';
import { LINE_BARS, PHRASE_BARS, wholeBars } from '../grid.ts';
import type { MixStyle } from '../plan.ts';
import { tasteFor, type Taste } from '../style.ts';
import { glideHome } from '../tempo.ts';
import {
  automaticMixBars,
  bridgeHandover,
  chooseMix,
  handover,
  type LoadedTrack,
} from '../transition.ts';
import { startHold } from './hold.ts';
import { lockMix } from './lock.ts';
import {
  COMMIT_BARS,
  LEAD_S,
  MIN_LEAD_S,
  type Cruising,
  type Decision,
  type Step,
} from './state.ts';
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
  const decision =
    next.decision && holds(next.decision, state, nowS)
      ? next.decision
      : decide(state, next, taste, nowS);
  if (decision) {
    const line = dueLine(state, decision.bar, nowS);
    if (line)
      return lockMix(state, next, { line, maxBars: decision.maxBars, taste: decision.taste });
    return decision === next.decision ? null : [{ ...state, next: { ...next, decision } }, []];
  }

  // Nothing has to fit under the next track, so this one may play on.
  const lastBar = finalBar(live, { leaving, maxSoloBars, ...handover(live, next, taste) });
  const lastLine = dueLine(state, lastBar, nowS);
  if (!lastLine) return null;
  // The music is over, because the page was frozen. Anything is better than silence.
  const drop = lastLine.bar >= wholeBars(live.analysis);
  return lockMix(state, next, { line: lastLine, maxBars: 8, taste, drop });
}

/** Between which genres our own band may lead, so that its sounds can be ready. None while it rests or nobody wants it. */
export function bandGenres(state: Cruising): readonly Genre[] {
  const { live, next } = state;
  if (next.status !== 'ready') return [];
  // Also as the last resort: whether two songs fit in another way is only clear when they are mixed, and Mix Next does that
  // at once.
  const { mixes, reserve } = tasteFor(state, live.analysis, next.analysis);
  if (![...mixes, ...reserve].includes('bridge')) return [];
  const genres = [live, next].map(({ analysis }) => genreOf(analysis));
  return [...new Set(genres.filter((genre) => genre !== null))];
}

/** Not when the listener has changed their mind, the moment was missed, or the live song has glided on since. */
function holds(decision: Decision, state: Cruising, nowS: number): boolean {
  const { live, preset, leaving } = state;
  const isMissed = timeOfBar(live, decision.bar) < earliestLineS(state, nowS);
  const isSame = decision.preset === preset && decision.leaving === leaving;
  return isSame && decision.rate === lastSegment(live).rate && !isMissed;
}

/** Chooses the style and the moment. Null while all moments are far, and when there is no room for any style yet. */
function decide(state: Cruising, next: LoadedTrack, taste: Taste, nowS: number): Decision | null {
  const { live, maxSoloBars, preset, leaving } = state;
  const momentOf = (style: MixStyle) => {
    const maxBars = automaticMixBars(style, live.analysis, next.analysis);
    const bar =
      style === 'bridge'
        ? finalBar(live, { leaving, maxSoloBars, ...bridgeHandover(live) })
        : automaticBar(live, maxBars, maxSoloBars);
    return { style, maxBars, bar };
  };
  // Where the music would sink, it may help to begin a line earlier or later. A style that the listener chose keeps its
  // moment, however that sounds.
  const canTell = preset === 'auto' && live.analysis.levels && next.analysis.levels;
  const shifts = canTell ? [0, -LINE_BARS, LINE_BARS] : [0];
  const isFar = (style: MixStyle) =>
    nowS < timeOfBar(live, momentOf(style).bar + Math.min(...shifts) - COMMIT_BARS);
  // Whether two songs fit takes too long to ask all the time.
  if ([...taste.mixes, ...taste.reserve].every(isFar)) return null;

  const lineAt = (bar: number) => dueLine(state, bar, nowS) ?? { bar, timeS: timeOfBar(live, bar) };
  const choose = (styles: readonly MixStyle[]) => {
    const moments = styles.map(momentOf);
    const rounds = shifts.map((shift) =>
      moments
        // The track should stand alone for a phrase.
        .filter(({ bar }) => !shift || bar + shift >= live.entryBar + PHRASE_BARS)
        .map(({ bar, ...moment }) => ({ ...moment, line: lineAt(bar + shift), band: taste.band })),
    );
    return chooseMix(live, next, rounds);
  };
  const choice = choose(taste.mixes) ?? choose(taste.reserve);
  if (!choice) return null;
  const { style, maxBars, line } = choice;
  const { rate } = lastSegment(live);
  return { preset, leaving, rate, bar: line.bar, maxBars, taste: { ...taste, mixes: [style] } };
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
