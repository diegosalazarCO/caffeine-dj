import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchTempo, nextBoundary, srcOfBeat, ctxAt, glideStep, type DeckClock } from './grid.ts';
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
test('worked examples', () => {
  assert.deepEqual(matchTempo(70, 140), { ok: true, k: 2, rate: 1 });
  assert.deepEqual(matchTempo(140, 70), { ok: true, k: 0.5, rate: 1 });
  const m = matchTempo(124, 128);
  assert.ok(m.ok && m.k === 1 && Math.abs(m.rate - 0.96875) < 1e-12);
  assert.equal(matchTempo(124, 100).ok, false);
  const d = matchTempo(90, 174);
  assert.ok(d.ok && d.k === 2 && Math.abs(d.rate - 1.0344827) < 1e-6);
});
test('10 000 random pairs: every B beat falls on a master beat', () => {
  let ok = 0;
  for (let i = 0; i < 10000; i++) {
    const gA = { bpm: rnd(60, 180), firstDownbeat: rnd(0, 3), confidence: 1 },
      gB = { bpm: rnd(60, 180), firstDownbeat: rnd(0, 3), confidence: 1 };
    const cA: DeckClock = { ctx: rnd(0, 500), src: rnd(0, 200), rate: rnd(0.9, 1.1) };
    const m = matchTempo(gA.bpm * cA.rate, gB.bpm);
    if (!m.ok) continue;
    ok++;
    const T0 = nextBoundary(gA, cA, cA.ctx + 0.5, 4);
    assert.ok(T0.time >= cA.ctx + 0.5 - 1e-3);
    assert.equal(T0.beat % 16, 0);
    const cB: DeckClock = { ctx: T0.time, src: srcOfBeat(gB, 0), rate: m.rate };
    for (const n of [0, 4, 32, 64])
      assert.ok(
        Math.abs(ctxAt(cA, srcOfBeat(gA, T0.beat + n)) - ctxAt(cB, srcOfBeat(gB, n * m.k))) < 1e-7,
      );
  }
  console.log(`matched ${ok} of 10000 uniform 60..180 BPM pairs`);
});
test('glide', () => {
  let r = 1.1,
    n = 0;
  while (r !== 1) {
    const q = glideStep(r);
    assert.ok(Math.abs(q / r - 1) <= 0.00501);
    r = q;
    n++;
  }
  assert.equal(n, 20);
  r = 0.9;
  n = 0;
  while (r !== 1) {
    r = glideStep(r);
    n++;
  }
  console.log('bars from 0.9:', n);
});
