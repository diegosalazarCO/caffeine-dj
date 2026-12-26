// The page that a script turns into a music video: the figure and the score of a song of our own, from its sheet. The
// script opens it in a browser without a window, hands it the sheet, asks for one moment after the other through `video`
// on the window, and takes a picture of each. Only the dev server serves this page. The public build does not contain it.
//
// `?figure=` names one of the figures in `leg/figures.ts`. Without it the one leg plays. `?layout=` names what is in the
// picture (`plans.ts`): `body`, which is the figure with the score that it plays, `score` or `figure`.
//
//   await video.load(sheet, { title, credit })   the figure stands there, as large as the window
//   video.frame(timeS)                           it is painted as it is at this time of the song
import { mount } from 'svelte';
import { FIGURES } from '../leg/figures.ts';
import { LAYOUTS } from './plans.ts';
import Video from './Video.svelte';

const query = new URLSearchParams(location.search);
const wanted = query.get('figure') ?? FIGURES[0].name;
const figure = FIGURES.find(({ name }) => name === wanted)?.name;
const laid = query.get('layout') ?? LAYOUTS[0];
const layout = LAYOUTS.find((name) => name === laid);
// A film of the wrong picture would take as long to make as the right one.
const refusal = !figure
  ? `No figure is called "${wanted}". There are: ${FIGURES.map(({ name }) => name).join(', ')}.`
  : !layout
    ? `No layout is called "${laid}". There are: ${LAYOUTS.join(', ')}.`
    : null;
if (!figure || !layout) {
  const refuse = () => {
    throw new Error(refusal!);
  };
  Object.assign(window, { video: { load: async () => refuse(), frame: refuse } });
} else {
  const { load, frame } = mount(Video, {
    target: document.getElementById('app')!,
    props: { figure, layout },
  });
  Object.assign(window, { video: { load, frame } });
}
