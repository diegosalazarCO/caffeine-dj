import { expect, it } from 'vitest';
import { mean, quantile, roundTo } from './stats.ts';

it('finds quantiles without changing the input', () => {
  const values = [5, 1, 3];
  expect([quantile(values, 0), quantile(values, 0.5), quantile(values, 1)]).toEqual([1, 3, 5]);
  expect(values).toEqual([5, 1, 3]);
  expect(quantile([], 0.5)).toBeNaN();
});

it('averages, and has no answer for nothing', () => {
  expect(mean(Float64Array.of(1, 2, 6))).toBe(3);
  expect(mean([])).toBeNaN();
});

it('rounds to a number of digits', () => {
  expect(roundTo(1.005, 1)).toBe(1);
  expect(roundTo(-7.25, 0)).toBe(-7);
});
