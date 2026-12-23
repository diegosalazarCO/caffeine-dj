import { expect, it } from 'vitest';
import { dbToGain, gainToDb } from './decibels.ts';

it('converts between decibels and gain', () => {
  expect(dbToGain(0)).toBe(1);
  expect(dbToGain(-6)).toBeCloseTo(0.5012, 4);
  expect(gainToDb(0.5)).toBeCloseTo(-6.0206, 4);
  expect(gainToDb(-0.5)).toBe(gainToDb(0.5));
  expect(gainToDb(0)).toBe(-Infinity);
});
