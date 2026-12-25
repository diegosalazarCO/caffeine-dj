import { expect, it } from 'vitest';
import type { Stroke } from './part.ts';
import { withoutDoubles } from './perform.ts';

const stab: Stroke = { slot: null, drum: 'stab', kit: 'house', beat: 8, gain: 0.6 };

it('strikes a key once where the tune meets a chord: as hard as the louder, for as long as the longer', () => {
  const chord = [64, 67, 72].map((midi) => ({ ...stab, note: { midi, beats: 4 } }));
  const tune = { ...stab, gain: 1, note: { midi: 67, beats: 0.5 } };
  const other = { ...tune, kit: 'cumbia' as const };
  const later = { ...tune, beat: 8.5 };
  // Two genres have two pianos. The strokes stay in their order, because chance deals the recordings in that order.
  expect(withoutDoubles([...chord, tune, other, later])).toEqual([
    ...[chord[0], chord[2]],
    ...[{ ...tune, note: { midi: 67, beats: 4 } }, other, later],
  ]);
});

it('keeps the louder stroke of a drum, whoever plays it', () => {
  const loud: Stroke = { slot: null, drum: 'shaker', kit: 'urban', beat: 1, gain: 1 };
  const soft: Stroke = { ...loud, kit: 'jazz', gain: 0.3, isSoft: true };
  expect(withoutDoubles([soft, loud])).toEqual([loud]);
  expect(withoutDoubles([loud, soft])).toEqual([loud]);
});
