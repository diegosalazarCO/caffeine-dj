import { expect, it } from 'vitest';
import { dbToGain, dbToPower, gainToDb, powerToDb } from './decibels.ts';

it('converts between decibels and gain', () => {
  expect(dbToGain(0)).toBe(1);
  expect(dbToGain(-6)).toBeCloseTo(0.5012, 4);
  expect(gainToDb(0.5)).toBeCloseTo(-6.0206, 4);
  expect(gainToDb(-0.5)).toBe(gainToDb(0.5));
  expect(gainToDb(0)).toBe(-Infinity);
});

it('converts between decibels and power', () => {
  expect(dbToPower(0)).toBe(1);
  expect(dbToPower(-20)).toBeCloseTo(dbToGain(-20) ** 2, 10);
  expect(powerToDb(dbToPower(-7))).toBeCloseTo(-7, 10);
  expect(powerToDb(0)).toBe(-Infinity);
  expect(dbToPower(-Infinity)).toBe(0);
});
