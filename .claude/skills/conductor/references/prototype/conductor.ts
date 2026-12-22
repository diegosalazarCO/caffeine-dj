import {
  GLIDE_HOLD_BARS,
  LEAD_SEC,
  MANUAL_BARS,
  MIN_CONFIDENCE,
  PHRASE_BARS,
  beatOfSrc,
  ctxAt,
  glideStep,
  liveBpm,
  matchTempo,
  nextBoundary,
  srcAt,
  srcOfBeat,
  wholeBars,
  type DeckClock,
  type TrackAnalysis,
} from './grid.ts';
import { blend, brakeCut, dropCut, glitch, sweep, type Plan } from './plan.ts';

export type Preset = 'blend' | 'sweep' | 'glitch';
export type Phase =
  'IDLE' | 'ANALYZING' | 'CRUISING' | 'PHASE_LOCKING' | 'TRANSITIONING' | 'DECK_SWAP' | 'HOLD_LOOP';
export interface Deck {
  readonly id: string;
  readonly a: TrackAnalysis;
  readonly clock: DeckClock;
  readonly entryBar: number;
}
export type Next =
  | { readonly s: 'empty' }
  | { readonly s: 'loading'; readonly id: string }
  | { readonly s: 'ready'; readonly id: string; readonly a: TrackAnalysis };
export interface Lock {
  readonly plan: Plan | typeof SAFE_FADE;
  readonly t0: number;
  readonly t1: number;
  readonly incoming: Deck;
}
export interface State {
  readonly phase: Phase;
  readonly preset: Preset;
  readonly live?: Deck;
  readonly next: Next;
  readonly mix?: Lock;
  readonly pendingRate?: { at: number; clock: DeckClock };
  readonly mixRequested: boolean;
  readonly buildHeld: boolean;
  readonly loop?: { startBar: number; endBar: number; passes: number };
  readonly fails: number;
  readonly reason: 'new' | 'ended' | 'starved' | 'error';
}
export type Event =
  | { t: 'START' | 'TICK' | 'MIX_NEXT' | 'BUILD_DOWN' | 'BUILD_UP' | 'DECK_RELEASED'; now: number }
  | { t: 'LOADED'; now: number; id: string; a: TrackAnalysis }
  | { t: 'LOAD_FAILED'; now: number; id: string }
  | { t: 'QUEUE_CHANGED'; now: number }
  | { t: 'SET_PRESET'; now: number; preset: Preset };
export type Cmd =
  | { c: 'loadNext' }
  | { c: 'evictNext' }
  | { c: 'play'; deck: Deck }
  | { c: 'runPlan'; lock: Lock }
  | { c: 'setRate'; at: number; rate: number }
  | { c: 'release'; id: string }
  | { c: 'loop'; startBar: number; endBar: number; at: number }
  | { c: 'unloop' }
  | { c: 'fadeOut'; at: number };
export const SAFE_FADE = { id: 'safeFade', seconds: 4 } as const;
export const MAX_FAILS = 3,
  MAX_LOOP_BARS = 64;
export const initial: State = {
  phase: 'IDLE',
  preset: 'blend',
  next: { s: 'empty' },
  mixRequested: false,
  buildHeld: false,
  fails: 0,
  reason: 'new',
};

const barLen = (d: Deck) => 240 / liveBpm(d.a.grid, d.clock);
export const autoBar = (d: Deck, bars: number, maxSolo = Infinity) => {
  const last = Math.floor((wholeBars(d.a) - bars) / PHRASE_BARS) * PHRASE_BARS;
  return Math.max(
    0,
    Math.min(
      last,
      d.a.cues?.mixOutBar ?? last,
      Math.ceil((d.entryBar + maxSolo) / PHRASE_BARS) * PHRASE_BARS,
    ),
  );
};
const autoLen = (p: Preset): 8 | 16 => (p === 'blend' ? 16 : 8);
const planOf = (p: Preset, n: 8 | 16) => ({ blend, sweep, glitch })[p](n);

function lock(s: State, t0: { bar: number; time: number }, want: 8 | 16, force?: Plan): State {
  const A = s.live!,
    n = s.next as Extract<Next, { s: 'ready' }>,
    B = n.a,
    clock = s.pendingRate?.clock ?? A.clock;
  const m = matchTempo(liveBpm(A.a.grid, clock), B.grid.bpm);
  const sure = A.a.grid.confidence >= MIN_CONFIDENCE && B.grid.confidence >= MIN_CONFIDENCE;
  const k = m.ok ? m.k : 1,
    room = wholeBars(A.a) - t0.bar,
    barsB = wholeBars(B),
    isDrop = s.preset !== 'blend';
  const usable = (bar: number | undefined) =>
    bar !== undefined && barsB - bar >= 2 * PHRASE_BARS ? bar : undefined; // a cue too close to B's end is ignored
  const drop = usable(B.cues?.dropBar),
    mixIn = usable(B.cues?.mixInBar) ?? 0;
  const entryFor = (N: number) =>
    isDrop && drop !== undefined ? Math.max(0, drop - N * k) : mixIn;
  const len = ([16, 8] as const).find(
    (N) => N <= want && N <= room && (barsB - entryFor(N)) / k >= 2 * N + PHRASE_BARS,
  );
  const plan = force ?? (!sure ? SAFE_FADE : !m.ok || !len ? brakeCut : planOf(s.preset, len));
  const matched = m.ok && sure,
    rate = matched ? m.rate : 1;
  const bar = 240 / liveBpm(A.a.grid, clock),
    dur = 'seconds' in plan ? plan.seconds : plan.bars * bar;
  const overlap = 'beatMatched' in plan && plan.beatMatched,
    pre = overlap ? plan.bars * k : 0; // B bars heard (or teased) before t1
  const entry = overlap ? entryFor(plan.bars) : 'seconds' in plan ? mixIn : (drop ?? mixIn); // hard cuts land on B's drop
  // unmatched B starts at t1 (no overlap); safeFade starts B one second in; matched B starts at t0
  const startB = 'seconds' in plan ? t0.time + 1 : overlap ? t0.time : t0.time + dur;
  const incoming: Deck = {
    id: n.id,
    a: B,
    clock: { ctx: startB, src: srcOfBeat(B.grid, entry * 4), rate },
    entryBar: entry + pre,
  };
  return {
    ...s,
    phase: 'PHASE_LOCKING',
    mixRequested: false,
    loop: undefined,
    mix: { plan, t0: t0.time, t1: t0.time + dur, incoming },
  };
}

export function step(s0: State, e: Event, maxSolo = Infinity): [State, Cmd[]] {
  const out: Cmd[] = [];
  let s = s0;
  switch (e.t) {
    case 'SET_PRESET':
      return [{ ...s, preset: e.preset }, out]; // read at lock time, so a running mix is unaffected
    case 'BUILD_DOWN':
      return [{ ...s, buildHeld: true }, out];
    case 'START':
      if (s.phase !== 'IDLE') return [s, out];
      return [
        { ...initial, preset: s.preset, phase: 'ANALYZING', next: { s: 'loading', id: '?' } },
        [{ c: 'loadNext' }],
      ];
    case 'QUEUE_CHANGED': // user tapped "Queue Next": swap the preload if it is not committed yet
      if ((s.phase === 'CRUISING' || s.phase === 'HOLD_LOOP') && s.next.s !== 'empty')
        return [{ ...s, next: { s: 'loading', id: '?' } }, [{ c: 'evictNext' }, { c: 'loadNext' }]];
      return [s, out];
    case 'LOAD_FAILED': {
      const fails = s.fails + 1;
      if (s.phase === 'ANALYZING' && fails >= MAX_FAILS)
        return [{ ...initial, preset: s.preset, reason: 'error' }, out];
      return [{ ...s, fails, next: { s: 'loading', id: '?' } }, [{ c: 'loadNext' }]];
    }
    case 'LOADED': {
      if (s.phase !== 'ANALYZING') {
        s = { ...s, fails: 0, next: { s: 'ready', id: e.id, a: e.a } };
        break;
      }
      const live: Deck = {
        id: e.id,
        a: e.a,
        clock: { ctx: e.now + 0.1, src: 0, rate: 1 },
        entryBar: 0,
      };
      return [
        { ...s, phase: 'CRUISING', live, fails: 0, next: { s: 'loading', id: '?' } },
        [{ c: 'play', deck: live }, { c: 'loadNext' }],
      ];
    }
    case 'MIX_NEXT':
      if (s.phase === 'CRUISING' || s.phase === 'HOLD_LOOP') s = { ...s, mixRequested: true };
      break; // ignored elsewhere (button disabled)
    case 'BUILD_UP': {
      s = { ...s, buildHeld: false };
      if (s.mixRequested && s.next.s === 'ready' && s.live && s.phase === 'CRUISING') {
        const c = s.pendingRate?.clock ?? s.live.clock,
          b = nextBoundary(s.live.a.grid, c, Math.max(e.now + 0.05, s.pendingRate?.at ?? 0), 1);
        if (b.bar < wholeBars(s.live.a)) {
          s = lock(s, b, 8, dropCut);
          return [s, [{ c: 'runPlan', lock: s.mix! }]];
        }
      }
      break;
    }
    case 'DECK_RELEASED':
      if (s.phase !== 'DECK_SWAP') return [s, out];
      return [{ ...s, phase: 'CRUISING', next: { s: 'loading', id: '?' } }, [{ c: 'loadNext' }]];
  }
  const now = e.now;
  if (s.pendingRate && now >= s.pendingRate.at)
    s = { ...s, live: { ...s.live!, clock: s.pendingRate.clock }, pendingRate: undefined };
  if (s.phase === 'PHASE_LOCKING' && now >= s.mix!.t0) s = { ...s, phase: 'TRANSITIONING' };
  if (s.phase === 'TRANSITIONING' && now >= s.mix!.t1) {
    const old = s.live!;
    out.push({ c: 'release', id: old.id });
    return [
      {
        ...s,
        phase: 'DECK_SWAP',
        live: s.mix!.incoming,
        mix: undefined,
        next: { s: 'empty' },
        pendingRate: undefined,
      },
      out,
    ];
  }
  if (s.phase === 'HOLD_LOOP') {
    const L = s.loop!,
      A = s.live!,
      g = A.a.grid;
    let clock = A.clock,
      passes = L.passes;
    while (beatOfSrc(g, srcAt(clock, now)) >= L.endBar * 4) {
      clock = {
        ...clock,
        ctx: ctxAt(clock, srcOfBeat(g, L.endBar * 4)),
        src: srcOfBeat(g, L.startBar * 4),
      };
      passes++;
    }
    s = { ...s, live: { ...A, clock }, loop: { ...L, passes } };
    if (s.next.s === 'ready') {
      const b = nextBoundary(
        g,
        clock,
        now + LEAD_SEC,
        L.endBar - L.startBar >= PHRASE_BARS ? MANUAL_BARS : 1,
      );
      if (b.bar < L.endBar) {
        s = lock(s, b, 8);
        return [s, [...out, { c: 'unloop' }, { c: 'runPlan', lock: s.mix! }]];
      }
    } else if (passes * (L.endBar - L.startBar) >= MAX_LOOP_BARS)
      return [
        { ...initial, preset: s.preset, reason: 'starved' },
        [...out, { c: 'fadeOut', at: now }, { c: 'evictNext' }, { c: 'release', id: A.id }],
      ];
    return [s, out];
  }
  if (s.phase !== 'CRUISING') return [s, out];
  const A = s.live!,
    g = A.a.grid,
    clock = s.pendingRate?.clock ?? A.clock,
    from = Math.max(now + LEAD_SEC, s.pendingRate?.at ?? 0);
  const want = autoLen(s.preset);
  let bar = autoBar(A, want, maxSolo);
  if (bar <= A.entryBar && want === 16) bar = autoBar(A, 8, maxSolo);
  const time = ctxAt(clock, srcOfBeat(g, bar * 4)),
    commit = time - (MANUAL_BARS * 240) / liveBpm(g, clock);
  if (s.mixRequested && !s.buildHeld && s.next.s === 'ready') {
    const b = nextBoundary(g, clock, from, MANUAL_BARS);
    if (b.bar < wholeBars(A.a) && (b.time < time || time < from)) {
      s = lock(s, b, 8);
      return [s, [...out, { c: 'runPlan', lock: s.mix! }]];
    }
  }
  if (now >= commit && s.next.s === 'ready') {
    const late = time < from ? nextBoundary(g, clock, from, 1) : { bar, time }; // B arrived after the ideal phrase: next downbeat that still exists
    if (late.bar < wholeBars(A.a)) {
      s = lock(s, late, want);
      return [s, [...out, { c: 'runPlan', lock: s.mix! }]];
    }
  }
  if (now >= time - 2 && s.next.s !== 'ready') {
    // nothing to mix into: loop the last phrase instead of running out
    const endBar = Math.max(
        1,
        time < now
          ? Math.min(wholeBars(A.a), Math.ceil(beatOfSrc(g, srcAt(clock, now)) / 4))
          : bar || Math.min(PHRASE_BARS, wholeBars(A.a)),
      ),
      startBar = Math.max(0, endBar - PHRASE_BARS);
    return [
      {
        ...s,
        phase: 'HOLD_LOOP',
        loop: { startBar, endBar, passes: 0 },
        live: { ...A, clock },
        pendingRate: undefined,
      },
      [...out, { c: 'loop', startBar, endBar, at: ctxAt(clock, srcOfBeat(g, endBar * 4)) }],
    ];
  }
  if (A.clock.rate !== 1 && !s.pendingRate && now < commit) {
    const heldUntil = ctxAt(A.clock, srcOfBeat(g, (A.entryBar + GLIDE_HOLD_BARS) * 4)),
      b = nextBoundary(g, A.clock, Math.max(now + 0.2, heldUntil), 1);
    if (b.time - now < barLen(A) + 0.2) {
      const rate = glideStep(A.clock.rate),
        c = { ctx: b.time, src: srcAt(A.clock, b.time), rate };
      s = { ...s, pendingRate: { at: b.time, clock: c } };
      out.push({ c: 'setRate', at: b.time, rate });
    }
  }
  return [s, out];
}
