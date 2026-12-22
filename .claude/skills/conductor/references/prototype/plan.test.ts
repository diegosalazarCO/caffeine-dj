import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL, KILL, NEUTRAL, at, blend, type Lane } from './plan.ts';
for (const p of ALL)
  test(p.id, () => {
    const E = p.bars * 4;
    for (const side of ['out', 'in'] as const)
      for (const [lane, pts] of Object.entries(p[side]))
        for (let i = 1; i < pts.length; i++)
          assert.ok(pts[i]![0] >= pts[i - 1]![0], `${side}.${lane} sorted`);
    assert.equal(at(p, 'out', 'fader', E), at(p, 'out', 'fader', E + 1));
    assert.ok(at(p, 'out', 'fader', E) < 1e-9, 'A silent at end');
    for (const lane of Object.keys(NEUTRAL) as Lane[])
      assert.equal(at(p, 'in', lane, E), NEUTRAL[lane], `B.${lane} neutral at end`);
    if (E)
      for (const lane of Object.keys(NEUTRAL) as Lane[])
        assert.equal(at(p, 'out', lane, 0), NEUTRAL[lane], `A.${lane} neutral at start`);
    let bothLows = 0;
    for (let b = 0; b < E; b += 1 / 64) {
      const lowA =
        at(p, 'out', 'fader', b) *
        10 ** (at(p, 'out', 'low', b) / 20) *
        (at(p, 'out', 'hpf', b) > 150 ? 0 : 1);
      const lowB = at(p, 'in', 'fader', b) * 10 ** (at(p, 'in', 'low', b) / 20);
      if (lowA > 0.25 && lowB > 0.25) bothLows += 1 / 64;
      if (!p.beatMatched)
        assert.ok(
          !(at(p, 'out', 'fader', b) > 0 && at(p, 'in', 'fader', b) > 0),
          'unmatched decks never overlap',
        );
    }
    assert.ok(bothLows <= 0.25, `lows overlap ${bothLows} beats`);
  });
test('bass swap is complete exactly on the middle downbeat', () => {
  for (const n of [8, 16] as const) {
    const p = blend(n),
      H = n * 2;
    assert.equal(at(p, 'out', 'low', H), KILL);
    assert.equal(at(p, 'in', 'low', H), 0);
    assert.equal(at(p, 'out', 'low', H - 0.25), 0);
  }
});
test('equal power', () => {
  const p = blend(8);
  for (let b = 0; b <= 32; b++)
    assert.ok(Math.abs(at(p, 'out', 'fader', b) ** 2 + at(p, 'in', 'fader', b) ** 2 - 1) < 1e-12);
});
