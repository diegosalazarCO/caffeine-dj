import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initial, step, type Event, type State, type Cmd } from './conductor.ts';
import type { TrackAnalysis } from './grid.ts';
const tr = (bpm: number, bars = 128, confidence = 1): TrackAnalysis => ({
  musicEnd: (bars * 240) / bpm + 0.01,
  grid: { bpm, firstDownbeat: 0, confidence },
});
function sim(
  a: TrackAnalysis,
  b: TrackAnalysis | null,
  script: [number, Partial<Event> & { t: string }][],
  until: number,
  solo = Infinity,
) {
  let s: State = initial;
  const log: { now: number; c: Cmd }[] = [],
    ph: string[] = [];
  let now = 0;
  const go = (e: any) => {
    const p = s.phase;
    let c;
    [s, c] = step(s, { ...e, now }, solo);
    log.push(...c.map((x: Cmd) => ({ now, c: x })));
    if (p !== s.phase) ph.push(`${s.phase}@${now.toFixed(1)}`);
  };
  go({ t: 'START' });
  go({ t: 'LOADED', id: 'a', a });
  if (b) go({ t: 'LOADED', id: 'b', a: b });
  const rest = [...script];
  while (now < until) {
    now += 0.1;
    while (rest.length && rest[0]![0] <= now) go(rest.shift()![1]);
    go({ t: 'TICK' });
    if (s.phase === 'DECK_SWAP') go({ t: 'DECK_RELEASED' });
  }
  return { s, ph, mix: log.find((l) => l.c.c === 'runPlan')?.c as any, log };
}
test('120->126 blend: auto 16 bars, starts at bar 112, B at 120', () => {
  const r = sim(tr(120), tr(126), [], 260);
  assert.equal(r.mix.lock.plan.id, 'blend16');
  assert.ok(Math.abs(r.mix.lock.t0 - 224.1) < 1e-6);
  assert.ok(Math.abs(r.mix.lock.incoming.clock.rate - 120 / 126) < 1e-9);
  console.log(r.ph.join(' '));
});
test('120->100 cannot match: brakeCut, B native', () => {
  const r = sim(tr(120), tr(100), [], 260);
  assert.equal(r.mix.lock.plan.id, 'brakeCut');
  assert.equal(r.mix.lock.incoming.clock.rate, 1);
});
test('low confidence: safeFade', () =>
  assert.equal(sim(tr(120), tr(120, 128, 0.2), [], 260).mix.lock.plan.id, 'safeFade'));
test('Mix Next at 20 s: 8 bars from the next 4-bar line (bar 12)', () => {
  const r = sim(tr(120), tr(120), [[20, { t: 'MIX_NEXT' }]], 60);
  assert.equal(r.mix.lock.plan.id, 'blend8');
  assert.ok(Math.abs(r.mix.lock.t0 - 24.1) < 1e-6);
  console.log(r.ph.join(' '));
});
test('Mix Next twice and during the transition: one mix', () => {
  const r = sim(
    tr(120),
    tr(120),
    [
      [20, { t: 'MIX_NEXT' }],
      [21, { t: 'MIX_NEXT' }],
      [30, { t: 'MIX_NEXT' }],
    ],
    100,
  );
  assert.equal(r.log.filter((l) => l.c.c === 'runPlan').length, 1);
  assert.equal(r.s.mixRequested, false);
});
test('Mix Next while B loads: latched, mixes at the first 4-bar line after B is ready', () => {
  const r = sim(
    tr(120),
    null,
    [
      [20, { t: 'MIX_NEXT' }],
      [33, { t: 'LOADED', id: 'b', a: tr(120) }],
    ],
    60,
  );
  assert.ok(Math.abs(r.mix.lock.t0 - 40.1) < 1e-6);
});
test('B never arrives: loops the last phrase, then stops cleanly', () => {
  const r = sim(tr(120, 40), null, [], 300);
  assert.equal(r.s.phase, 'IDLE');
  assert.equal(r.s.reason, 'starved');
  console.log(r.ph.join(' '), JSON.stringify(r.log.find((l) => l.c.c === 'loop')!.c));
});
test('Build held, Mix Next, release: hard drop into B on the next downbeat', () => {
  const r = sim(
    tr(120),
    tr(100),
    [
      [20, { t: 'BUILD_DOWN' }],
      [22, { t: 'MIX_NEXT' }],
      [25, { t: 'BUILD_UP' }],
    ],
    40,
  );
  assert.equal(r.mix.lock.plan.id, 'dropCut');
  assert.ok(Math.abs(r.mix.lock.t0 - 26.1) < 1e-6);
});
test('short track (20 bars) between two long ones never gets two overlapping transitions', () =>
  assert.equal(sim(tr(120), tr(120, 20), [], 260).mix.lock.plan.id, 'brakeCut'));
test('demo mode solo cap 32 bars', () => {
  const r = sim(tr(120), tr(120), [], 120, 32);
  assert.ok(Math.abs(r.mix.lock.t0 - 64.1) < 1e-6);
});
