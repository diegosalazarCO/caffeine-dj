import { expect, it } from 'vitest';
import { FIGURES, figureNamed } from './figures.ts';

it('finds the figure that was chosen, and the first one for a name that nobody knows', () => {
  expect(figureNamed('crossed').label).toBe('Crossed legs');
  for (const name of [undefined, '', 'an octopus']) expect(figureNamed(name)).toBe(FIGURES[0]);
});
