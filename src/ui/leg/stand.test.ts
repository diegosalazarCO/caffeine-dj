import { expect, it } from 'vitest';
import { standIn } from './stand.ts';
import { ROOMS } from './testing.ts';

it('leans back further the wider the page is', () => {
  const lean = (width: number) => standIn({ width, height: 700 }, 500).lean;
  expect(lean(350)).toBeLessThan(lean(700));
  expect(lean(700)).toBeLessThan(lean(1400));
  expect(lean(1400)).toBeLessThan(lean(2100));
  // But never flat.
  expect(lean(7000)).toBe(lean(2100));
});

it('is as large as it was when the leg was drawn with fine lines only', () => {
  // Pixels for a centimetre, in the order of the rooms.
  const before = [7.26, 5.48, 4.49, 7.2, 7.84, 4.44, 2.87, 10.75, 7.63, 9.47, 15.21, 18.51];
  ROOMS.forEach((room, i) => {
    expect(Math.abs(standIn(room, room.handle).scale / before[i]! - 1)).toBeLessThan(0.02);
  });
});
