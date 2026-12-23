import { describe, expect, it } from 'vitest';
import { Memory } from './memory.ts';

/** Remembers the time itself, and its double, for two seconds. */
function clock(perSecond: number): Memory {
  const memory = new Memory(2, 60);
  for (let i = 1; i <= 2 * perSecond; i++) {
    const [before, now] = [(i - 1) / perSecond, i / perSecond];
    memory.pass([before, 2 * before], [now, 2 * now], 1 / perSecond);
  }
  return memory;
}

describe('Memory', () => {
  it.each([24, 30, 60, 90, 144])('knows what was a moment ago at %i pictures a second', (fps) => {
    const memory = clock(fps);
    for (const ago of [0.1, 0.25, 0.5, 0.9]) {
      expect(memory.ago(0, ago)).toBeCloseTo(2 - ago, 2);
      expect(memory.ago(1, ago)).toBeCloseTo(4 - 2 * ago, 2);
    }
  });

  it('writes nothing while no time passes', () => {
    const memory = clock(60);
    const before = memory.ago(0, 0.3);
    memory.pass([9, 9], [9, 9], 0);
    expect(memory.ago(0, 0.3)).toBe(before);
  });

  it('can begin as if it had always been like this', () => {
    const memory = new Memory(2, 60);
    memory.fill(1, 0.7);
    expect(memory.ago(0, 0.5)).toBe(0);
    expect(memory.ago(1, 0.5)).toBeCloseTo(0.7);
  });

  it('goes on with what another one remembers', () => {
    const [one, other] = [new Memory(2, 60), clock(60)];
    one.follow(other);
    other.fill(0, 0);
    expect(one.ago(0, 0.3)).toBeCloseTo(1.7, 2);
  });
});
