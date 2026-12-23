import { expect, it } from 'vitest';
import { minutes } from './time.ts';

it('counts whole seconds, and never shows 60 of them', () => {
  expect([0, 9.99, 59.99, 60, 187.4].map(minutes)).toEqual([
    '0:00',
    '0:09',
    '0:59',
    '1:00',
    '3:07',
  ]);
});
