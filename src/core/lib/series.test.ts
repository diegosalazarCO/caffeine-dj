import { expect, it } from 'vitest';
import { indexOfValue, valueAtIndex } from './series.ts';

const uneven = [10, 10.5, 11.1, 11.5];

it('reads between the entries, and back', () => {
  expect(valueAtIndex(uneven, 1)).toBe(10.5);
  expect(valueAtIndex(uneven, 1.5)).toBeCloseTo(10.8, 12);
  for (const index of [0, 0.25, 1, 2.75, 3])
    expect(indexOfValue(uneven, valueAtIndex(uneven, index))).toBeCloseTo(index, 9);
});

it('stays inside the list', () => {
  expect(valueAtIndex(uneven, -1)).toBe(10);
  expect(valueAtIndex(uneven, 9)).toBe(11.5);
  expect(indexOfValue(uneven, 9)).toBe(0);
  expect(indexOfValue(uneven, 12)).toBe(3);
  expect(valueAtIndex([7], 0)).toBe(7);
  expect(indexOfValue([7], 7)).toBe(0);
});
