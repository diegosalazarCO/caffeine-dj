import { describe, expect, it } from 'vitest';
import { glideHome, matchTempo } from './tempo.ts';

describe('matchTempo', () => {
  it('stretches the next track to the live one when they are close', () => {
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

describe('glideHome', () => {
  it.each([
    [1.1, 20],
    [0.9, 22],
  ])('takes %d home in %i bars, never more than 0.5%% at once', (start, bars) => {
    let rate = start;
    let steps = 0;
    while (rate !== 1) {
      const next = glideHome(rate);
      expect(Math.abs(next / rate - 1)).toBeLessThanOrEqual(0.005 + 1e-12);
      rate = next;
      steps++;
    }
    expect(steps).toBe(bars);
  });
});
