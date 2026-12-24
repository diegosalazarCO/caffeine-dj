// The figures that the DJ changes between, and that a listener can choose from.
import { CROSSED_LEGS } from './crossed-legs.ts';
import { HAND } from './hand.ts';
import { ONE_LEG } from './one-leg.ts';

/** The page begins with the first one, and the DJ takes them in this order. */
export const FIGURES = [
  { name: 'one', label: 'One leg', design: ONE_LEG },
  { name: 'crossed', label: 'Crossed legs', design: CROSSED_LEGS },
  { name: 'hand', label: 'Hand', design: HAND },
] as const;
export type FigureName = (typeof FIGURES)[number]['name'];

/** One figure that stays, or `auto`: the DJ changes them. */
export type ChosenFigure = FigureName | 'auto';

const indexOf = (name: string | undefined) => FIGURES.findIndex((figure) => figure.name === name);

export const designOf = (name: FigureName) => FIGURES[indexOf(name)]!.design;

/** The one that the DJ sends in after this one. */
export const figureAfter = (name: FigureName): FigureName =>
  FIGURES[(indexOf(name) + 1) % FIGURES.length]!.name;

/** What was chosen, if anything was. A name may come from another version of the app, and that figure may be gone. */
export const chosenFigure = (name: string | undefined): ChosenFigure =>
  FIGURES[indexOf(name)]?.name ?? 'auto';
