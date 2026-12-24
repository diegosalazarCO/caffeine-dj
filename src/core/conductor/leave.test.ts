import { describe, expect, it } from 'vitest';
import type { Mix, Plan, Point } from '../plan.ts';
import { canFade } from './leave.ts';

/** A mix of 8 beats of half a second, from second 10 to 14, with these faders. */
const mixOf = (outgoing: readonly Point[], incoming: readonly Point[], more: object = {}): Mix =>
  ({
    plan: {
      outgoing: { fader: outgoing },
      incoming: { fader: incoming },
      ...more,
    } as unknown as Plan,
    ...{ startS: 10, endS: 14 },
    beatTimesS: Array.from({ length: 9 }, (_, beat) => 10 + beat / 2),
  }) as unknown as Mix;

/** Both are loud in the middle. */
const blend = mixOf(
  [
    [4, 1, 'linear'],
    [8, 0, 'linear'],
  ],
  [
    [0, 0, 'linear'],
    [4, 1, 'linear'],
  ],
);
/** The second song comes at the end, when the first one stops. */
const cut = mixOf(
  [[8, 0, 'step']],
  [
    [0, 0, 'step'],
    [8, 1, 'step'],
  ],
);

describe('songs that are to fade out in the middle of a mix', () => {
  it('can do so while one of them is heard for as long as that takes', () => {
    expect([5, 9.9, 11.6, 12, 13.9, 14, 20].map((nowS) => canFade(blend, nowS))).toEqual(
      Array(7).fill(true),
    );
  });

  it('cannot when the one that is heard is about to stop, until the other one is there', () => {
    expect([5, 10, 11.9].map((nowS) => canFade(cut, nowS))).toEqual([true, true, true]);
    expect([12.1, 13, 13.9].map((nowS) => canFade(cut, nowS))).toEqual([false, false, false]);
    expect([14, 15].map((nowS) => canFade(cut, nowS))).toEqual([true, true]);
  });

  it('cannot while our own band plays between them, as nobody can silence it', () => {
    const bridge = mixOf([[4, 0, 'step']], [[0, 0, 'step']], { drums: {} });
    expect(canFade(bridge, 12)).toBe(false);
  });
});
