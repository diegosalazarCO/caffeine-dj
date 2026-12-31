// The page that draws a song with the woman of cables: its score runs into the opening in her head, and on through her
// cables. It works as `video.ts` does, and only the dev server serves it. The maps of her drawing and the waves of
// the song are not in this repository: the script that opens the page answers for `maps/`.
//
//   await video.load(sheet, { title, credit })   she stands there, as large as the window
//   video.frame(timeS)                           she is painted as she is at this time of the song
//
// It stands upright or lies wide, as the window does.
import { mount } from 'svelte';
import type { Points } from '../../../core/sheet/sheet.ts';
import type { Words } from '../Video.svelte';
import type { Maps } from './body.ts';
import Woman from './Woman.svelte';

const view = innerHeight > innerWidth ? 'upright' : 'wide';
const { load, frame } = mount(Woman, {
  target: document.getElementById('app')!,
  props: { view },
});

async function read(name: string): Promise<Response> {
  const answer = await fetch(new URL(`maps/${name}`, location.href));
  if (!answer.ok) throw new Error(`No map ${name}: ${answer.status}`);
  return answer;
}
async function mapsOf(): Promise<Maps> {
  const bytes = async (name: string) => (await read(`${view}/${name}`)).arrayBuffer();
  const [facts, ink, way, owner, soft, sway] = await Promise.all([
    read(`${view}/maps.json`).then((answer) => answer.json()),
    ...['ink.u8', 'way.f32', 'owner.u8', 'soft.u8', 'sway.i8'].map(bytes),
  ]);
  return {
    ...facts,
    ink: new Uint8Array(ink!),
    way: new Float32Array(way!),
    owner: new Uint8Array(owner!),
    soft: new Uint8Array(soft!),
    sway: new Int8Array(sway!),
  };
}

Object.assign(window, {
  video: {
    async load(sheet: unknown, words?: Words) {
      const [film, waves, maps] = await Promise.all([
        read('film.json').then((answer) => answer.json() as Promise<{ room: Points }>),
        read('waves.f32').then((answer) => answer.arrayBuffer()),
        mapsOf(),
      ]);
      await load(sheet, words, { maps, waves: new Float32Array(waves), room: film.room });
    },
    frame,
  },
});
