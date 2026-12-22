import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SAFE_FADE,
  initial,
  step,
  type Cmd,
  type Event,
  type Lock,
  type Phase,
  type State,
} from './conductor.ts';
import { beatOfSrc, liveBpm, srcAt, wholeBars, type TrackAnalysis } from './grid.ts';
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const stats: Record<string, number> = {},
  phases: Record<string, number> = {};
const ALLOWED: Record<Phase, Phase[]> = {
  IDLE: ['ANALYZING'],
  ANALYZING: ['CRUISING', 'IDLE'],
  CRUISING: ['PHASE_LOCKING', 'HOLD_LOOP'],
  PHASE_LOCKING: ['TRANSITIONING', 'DECK_SWAP'],
  TRANSITIONING: ['DECK_SWAP'],
  DECK_SWAP: ['CRUISING'],
  HOLD_LOOP: ['PHASE_LOCKING', 'IDLE'],
};
function run(seed: number, simSec: number) {
  const r = rng(seed),
    rr = (a: number, b: number) => a + r() * (b - a);
  let s: State = initial,
    now = 0,
    buffers = 0,
    loading = 0,
    peak = 0,
    mixes = 0,
    reqAt = -1;
  const q: { at: number; e: Event }[] = [];
  let loadSeq = 0;
  const track = (): TrackAnalysis => {
    const bpm = r() < 0.6 ? rr(118, 134) : rr(70, 178);
    return {
      musicEnd: r() < 0.12 ? rr(5, 60) : rr(90, 420),
      grid: { bpm, firstDownbeat: rr(0, 1.5), confidence: r() < 0.1 ? 0.2 : 0.9 },
      ...(r() < 0.3 ? { cues: { dropBar: 32 } } : {}),
    };
  };
  const send = (e: Event) => {
    const before = s;
    let cmds: Cmd[];
    [s, cmds] = step(s, e, seed % 3 ? Infinity : 32);
    if (before.phase !== s.phase) {
      assert.ok(
        ALLOWED[before.phase].includes(s.phase),
        `seed ${seed}: ${before.phase} -> ${s.phase}`,
      );
      phases[`${before.phase}>${s.phase}`] = (phases[`${before.phase}>${s.phase}`] ?? 0) + 1;
    }
    for (const c of cmds)
      switch (c.c) {
        case 'loadNext': {
          loading++;
          const my = ++loadSeq;
          assert.ok(buffers + loading <= 2, `seed ${seed}: ${buffers}+${loading} buffers`);
          peak = Math.max(peak, buffers + loading);
          const id = `t${my}`,
            bad = r() < 0.15;
          q.push({
            at: now + (r() < 0.1 ? rr(20, 200) : rr(0.2, 8)),
            e: bad ? { t: 'LOAD_FAILED', now: 0, id } : { t: 'LOADED', now: 0, id, a: track() },
          });
          break;
        }
        case 'evictNext': {
          const i = q.findIndex((x) => x.e.t === 'LOADED' || x.e.t === 'LOAD_FAILED');
          if (i >= 0) {
            q.splice(i, 1);
            loading--;
          } else buffers--;
          break;
        }
        case 'release':
          buffers--;
          if (s.phase === 'DECK_SWAP')
            q.push({ at: now + 0.05, e: { t: 'DECK_RELEASED', now: 0 } });
          break;
        case 'setRate':
          assert.ok(c.at > now && c.rate >= 0.9 && c.rate <= 1.1);
          break;
        case 'runPlan':
          check(c.lock, before);
          mixes++;
          stats[c.lock.plan.id] = (stats[c.lock.plan.id] ?? 0) + 1;
          if (reqAt >= 0) {
            reqAt = -1;
          }
          break;
      }
  };
  const check = (l: Lock, before: State) => {
    const A = before.live!,
      clock =
        before.pendingRate && before.pendingRate.at <= l.t0 + 1e-6
          ? before.pendingRate.clock
          : s.live!.clock;
    const bA = beatOfSrc(A.a.grid, srcAt(clock, l.t0));
    assert.ok(l.t0 > now, `seed ${seed} t0 in the past`);
    assert.ok(
      Math.abs(bA - Math.round(bA / 4) * 4) < 1e-4,
      `seed ${seed}: T0 not on a downbeat (${bA})`,
    );
    if (l.plan !== SAFE_FADE) {
      const eA = beatOfSrc(A.a.grid, srcAt(clock, l.t1));
      assert.ok(
        eA <= wholeBars(A.a) * 4 + 1e-6,
        `seed ${seed} ${l.plan.id}: A runs out (${eA} > ${wholeBars(A.a) * 4})`,
      );
    }
    const B = l.incoming;
    assert.ok(B.clock.rate >= 0.9 && B.clock.rate <= 1.1);
    if ('beatMatched' in l.plan && l.plan.beatMatched) {
      const x = liveBpm(B.a.grid, B.clock) / liveBpm(A.a.grid, clock);
      assert.ok(
        [0.5, 1, 2].some((k) => Math.abs(x - k) < 1e-9),
        JSON.stringify({
          seed,
          x,
          now,
          phase: before.phase,
          t0: l.t0,
          t1: l.t1,
          pend: before.pendingRate,
          live: before.live!.clock,
          plan: l.plan.id,
        }),
      );
    } else if (l.plan !== SAFE_FADE) assert.ok(Math.abs(B.clock.ctx - l.t1) < 1e-9);
  };
  send({ t: 'START', now });
  while (now < simSec) {
    now += r() < 0.05 ? rr(0.9, 1.1) : 0.1; // 5 % of ticks arrive as late as in a hidden tab
    q.sort((a, b) => a.at - b.at);
    while (q.length && q[0]!.at <= now) {
      const { e } = q.shift()!;
      if (e.t === 'LOADED') {
        loading--;
        buffers++;
      }
      if (e.t === 'LOAD_FAILED') loading--;
      send({ ...e, now } as Event);
    }
    send({ t: 'TICK', now });
    const u = r();
    if (u < 0.004) send({ t: 'MIX_NEXT', now });
    else if (u < 0.006) send({ t: 'QUEUE_CHANGED', now });
    else if (u < 0.01) send({ t: 'BUILD_DOWN', now });
    else if (u < 0.02 && s.buildHeld) send({ t: 'BUILD_UP', now });
    else if (u < 0.022)
      send({
        t: 'SET_PRESET',
        now,
        preset: (['blend', 'sweep', 'glitch'] as const)[Math.floor(r() * 3)]!,
      });
    if (s.phase === 'IDLE') {
      stats[`idle:${s.reason}`] = (stats[`idle:${s.reason}`] ?? 0) + 1;
      send({ t: 'START', now });
    }
    if (s.live && s.phase !== 'IDLE') {
      // never silent: whichever deck is live still has music (0.3 s grace for a late tick)
      const c = s.live.clock,
        src = srcAt(c, now),
        over = src - s.live.a.musicEnd;
      const Bon = s.mix && now >= s.mix.incoming.clock.ctx;
      if (over > 0 && !Bon && s.phase !== 'ANALYZING') {
        stats.silentTicks = (stats.silentTicks ?? 0) + 1;
        if (stats.silentTicks < 12)
          console.log(
            JSON.stringify({
              seed,
              over: +over.toFixed(2),
              phase: s.phase,
              plan: s.mix?.plan.id,
              toT1: s.mix && +(s.mix.t1 - now).toFixed(2),
              next: s.next.s,
              end: +s.live.a.musicEnd.toFixed(1),
              bars: wholeBars(s.live.a),
              loop: s.loop,
            }),
          );
      }
      stats.ticks = (stats.ticks ?? 0) + 1;
    }
    assert.ok(buffers >= 0 && buffers + loading <= 2);
  }
  return { mixes, peak };
}
test('fuzz 400 sets of 1 h', () => {
  let mixes = 0,
    peak = 0;
  for (let i = 1; i <= 400; i++) {
    const o = run(i, 3600);
    mixes += o.mixes;
    peak = Math.max(peak, o.peak);
  }
  console.log({ mixes, peak }, stats, phases);
});
