// The page that a script turns into a music video: the figure alone, playing a song of our own from its sheet. The
// script opens it in a browser without a window, hands it the sheet, asks for one moment after the other through `video`
// on the window, and takes a picture of each. Only the dev server serves this page. The public build does not contain it.
//
// `?figure=` names one of the figures in `leg/figures.ts`. Without it the one leg plays.
//
//   await video.load(sheet, { title, credit })   the figure stands there, as large as the window
//   video.frame(timeS)                           it is painted as it is at this time of the song
import { mount } from 'svelte';
import { FIGURES } from '../leg/figures.ts';
import Video from './Video.svelte';

const wanted = new URLSearchParams(location.search).get('figure') ?? FIGURES[0].name;
const figure = FIGURES.find(({ name }) => name === wanted)?.name;
if (!figure) {
  const names = FIGURES.map(({ name }) => name).join(', ');
  // A film of the wrong figure would take as long to make as the right one.
  const refuse = () => {
    throw new Error(`No figure is called "${wanted}". There are: ${names}.`);
  };
  Object.assign(window, { video: { load: async () => refuse(), frame: refuse } });
} else {
  const { load, frame } = mount(Video, {
    target: document.getElementById('app')!,
    props: { figure },
  });
  Object.assign(window, { video: { load, frame } });
}
