import { expect, it } from 'vitest';
import { asShare, partWay, smoothStep } from './share.ts';

it('keeps a share between 0 and 1', () => {
  expect([-3, 0, 0.4, 1, 7].map(asShare)).toEqual([0, 0, 0.4, 1, 1]);
});

it('blends two numbers', () => {
  expect(partWay(10, 20, 0)).toBe(10);
  expect(partWay(10, 20, 0.25)).toBe(12.5);
  expect(partWay(10, 20, 1)).toBe(20);
});

it('steps softly, in both directions', () => {
  expect([1, 2, 3, 4, 5].map((value) => smoothStep(2, 4, value))).toEqual([0, 0, 0.5, 1, 1]);
  // It starts slowly, and is fastest in the middle.
  expect(smoothStep(0, 1, 0.1)).toBeLessThan(0.03);
  expect(smoothStep(1, 0, 0.1)).toBeGreaterThan(0.97);
});
