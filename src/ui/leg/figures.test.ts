import { expect, it } from 'vitest';
import { chosenFigure, designOf, figureAfter, FIGURES } from './figures.ts';

it('knows the figure that was chosen, and leaves it to the DJ when nobody chose one that there is', () => {
  for (const { name, design } of FIGURES) {
    expect(chosenFigure(name)).toBe(name);
    expect(designOf(name)).toBe(design);
  }
  for (const name of [undefined, '', 'auto', 'an octopus']) expect(chosenFigure(name)).toBe('auto');
});

it('brings every figure before one comes again', () => {
  const seen = new Set<string>();
  let name = FIGURES[0].name as (typeof FIGURES)[number]['name'];
  for (const _ of FIGURES) seen.add((name = figureAfter(name)));
  expect(seen.size).toBe(FIGURES.length);
  expect(name).toBe(FIGURES[0].name);
});
