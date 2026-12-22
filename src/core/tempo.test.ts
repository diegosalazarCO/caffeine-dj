import { describe, expect, it } from 'vitest';
import { matchTempo } from './tempo.ts';

describe('matchTempo', () => {
  it('stretches Deck B to Deck A when they are close', () => {
    expect(matchTempo(126, 120)).toEqual({ rate: 1.05, beatRatio: 1 });
  });

  it('uses half time so a 70 BPM track sits under 140 BPM without stretching', () => {
    expect(matchTempo(140, 70)).toEqual({ rate: 1, beatRatio: 0.5 });
  });

  it('uses double time for the opposite pair', () => {
    expect(matchTempo(70, 140)).toEqual({ rate: 1, beatRatio: 2 });
  });

  it.each([
    [132, 120, 1.1],
    [108, 120, 0.9],
  ])('accepts exactly 10%% (%i over %i)', (a, b, rate) => {
    expect(matchTempo(a, b)?.rate).toBeCloseTo(rate, 9);
  });

  it('refuses a pair that no option brings within 10%', () => {
    expect(matchTempo(100, 128)).toBeNull();
  });
});
