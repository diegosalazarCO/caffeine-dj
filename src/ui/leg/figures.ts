// The figures that a listener can choose from.
import { CROSSED_LEGS } from './crossed-legs.ts';
import { ONE_LEG } from './one-leg.ts';

/** The first one is there until somebody chooses. */
export const FIGURES = [
  { name: 'one', label: 'One leg', design: ONE_LEG },
  { name: 'crossed', label: 'Crossed legs', design: CROSSED_LEGS },
] as const;
export type FigureName = (typeof FIGURES)[number]['name'];

/** A name may come from another version of the app, and that figure may be gone. */
export const figureNamed = (name: string | undefined) =>
  FIGURES.find((figure) => figure.name === name) ?? FIGURES[0];
