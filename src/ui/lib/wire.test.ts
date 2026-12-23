import { expect, it } from 'vitest';
import { wirePaths } from './wire.ts';

it('is one line while a song plays alone', () => {
  expect(wirePaths(200, 12, null)).toEqual({ single: 'M0 12H200', pair: '' });
});

it('twists into a pair exactly where the songs are mixed', () => {
  const { single, pair } = wirePaths(200, 12, { from: 50, to: 85 });
  expect(single).toBe('M0 12H50M85 12H200');
  const strands = pair.split('M').slice(1);
  expect(strands).toHaveLength(2);
  for (const strand of strands) {
    expect(strand).toMatch(/^50 12q/);
    const bows = [...strand.matchAll(/q\S+ (\S+) (\S+) 0/g)];
    const length = bows.reduce((sum, [, , width]) => sum + Number(width), 0);
    expect(length).toBeCloseTo(35);
  }
  // Where one strand goes up the other goes down, or they would lie on each other.
  expect(strands[0]).toContain(' 8 ');
  expect(strands[1]!.indexOf(' -8 ')).toBe(strands[0]!.indexOf(' 8 '));
});

it('still shows a mix that is only a moment long', () => {
  const { pair } = wirePaths(150, 12, { from: 40, to: 42 });
  expect(pair.match(/q/g)).toHaveLength(4);
});
