import { describe, expect, it } from 'vitest';
import { bestPath } from './path.ts';

/** Rows of ten places that each prefer one of them. */
const rows = (...preferred: number[]) =>
  preferred.map((place) => Float64Array.from({ length: 10 }, (_, i) => (i === place ? 1 : 0)));

describe('bestPath', () => {
  it('stays where it is for a row or two that prefer another place', () => {
    const { places, worth } = bestPath(rows(2, 2, 2, 7, 2, 2), { jump: 1, step: 0.5 });
    expect(places).toEqual([2, 2, 2, 2, 2, 2]);
    expect(worth).toBe(5);
  });

  it('jumps when enough rows do, and pays for it once', () => {
    const { places, worth } = bestPath(rows(2, 2, 2, 7, 7, 7), { jump: 1, step: 0.5 });
    expect(places).toEqual([2, 2, 2, 7, 7, 7]);
    expect(worth).toBe(5);
  });

  it('follows a gradual change step by step', () => {
    const { places } = bestPath(rows(2, 3, 4, 5), { jump: 4, step: 0.1 });
    expect(places).toEqual([2, 3, 4, 5]);
  });
});
