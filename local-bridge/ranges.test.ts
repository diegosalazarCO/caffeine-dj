import { expect, it } from 'vitest';
import { parseRange } from './ranges.ts';

it.each([
  [undefined, 1000, 'full'],
  ['bytes=0-1', 1000, [0, 1]],
  ['bytes=-100', 1000, [900, 999]],
  ['bytes=-5000', 1000, [0, 999]],
  ['bytes=500-', 1000, [500, 999]],
  ['bytes=900-5000', 1000, [900, 999]],
  ['BYTES=0-', 1000, [0, 999]],
  ['bytes=1000-', 1000, 'unsatisfiable'],
  ['bytes=-0', 1000, 'unsatisfiable'],
  ['bytes=0-', 0, 'unsatisfiable'],
  ['bytes=0-1,5-6', 1000, 'full'],
  ['bytes=9-1', 1000, 'full'],
  ['bytes=-', 1000, 'full'],
  ['items=0-1', 1000, 'full'],
])('%s of %i bytes', (header, size, expected) => {
  const result = parseRange(header, size);
  if (typeof expected === 'string') expect(result).toEqual({ kind: expected });
  else expect(result).toEqual({ kind: 'partial', start: expected[0], end: expected[1] });
});
