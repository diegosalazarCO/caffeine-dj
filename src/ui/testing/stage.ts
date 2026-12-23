// The real interface and the real session over a mixer without sound, for the browser tests. A test moves
// the clock by hand, through `stage` on the window. The public build does not contain this page.
import { mount } from 'svelte';
import { writable } from 'svelte/store';
import { Session } from '../../app/session.ts';
import { FakeMixer } from '../../core/fake-mixer.ts';
import { steadyTrack } from '../../core/fake-tracks.ts';
import { SourceUnreachable, type Crate, type Mixer, type Track } from '../../core/ports.ts';
import App from '../App.svelte';

const analysisOf = (bpm: number) => steadyTrack(bpm, { bars: 96 });
const song = (id: string, title: string, artist: string, bpm: number): Track => ({
  id,
  title,
  artist,
  profile: analysisOf(bpm),
  credit: {
    license: id === 'toccata' ? 'CC0-1.0' : 'CC-BY-4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sourceUrl: `https://example.org/${id}`,
  },
});

const LIBRARIES: Record<string, Track[]> = {
  famous: [
    song('rising-sun', 'House of the Rising Sun', 'The Porch Players', 118),
    song('toccata', 'Toccata and Fugue in D minor', 'Elena Marsh', 122),
    song('saints', 'When the Saints Go Marching In', 'Harbour Street Brass', 124.6),
    song('mountain-king', 'In the Hall of the Mountain King', 'Kelvin Row', 126),
    song('greensleeves', 'Greensleeves', 'Ana Duarte Trio', 121),
  ],
  long: [
    song(
      'long-1',
      'Sometimes I Feel Like a Motherless Child, a Long Way from Home (Extended Midnight Version)',
      'The Very Reverend Bartholomew Featherstonehaugh and His Orchestra',
      118,
    ),
    song(
      'long-2',
      'Donaudampfschifffahrtsgesellschaftskapitänswalzer in seventeen movements, opus 314',
      'Österreichisch-Ungarisches Kammerorchester der Vereinigten Bühnen',
      122,
    ),
  ],
  empty: [],
};

const wants = new URLSearchParams(location.search);
const tracks = LIBRARIES[wants.get('library') ?? 'famous'] ?? [];
const mixer = new FakeMixer();
const interrupted = writable(false);
/** What the interface asked for, with the time of the clock. */
const calls: [string, ...unknown[]][] = [];
/** Songs that a test wants to fail or to keep waiting. */
const broken = new Set(wants.get('broken')?.split(','));
const waiting = new Map<string, () => void>();
const held = new Set(wants.get('held')?.split(','));
let online = !wants.has('offline');

const source = {
  async crates(): Promise<Crate[]> {
    if (!online) throw new SourceUnreachable('No network');
    return [{ id: 'demo', name: 'Songs', keepOrder: true, tracks }];
  },
  async read(id: string) {
    if (held.has(id)) await new Promise<void>((arrive) => waiting.set(id, arrive));
    const audio = new ArrayBuffer(4);
    if (broken.has(id)) mixer.brokenFiles.add(audio);
    const { profile } = tracks.find((track) => track.id === id)!;
    return { audio, analysis: analysisOf(profile!.grid.bpm) };
  },
};
const analyser = { analyse: () => Promise.reject(new Error('Every song here is analysed')) };

const session = new Session({ mixer, source, analyser }, { maxSoloBars: 32 });
(mixer as Mixer).movePad = (x, y) => void calls.push(['movePad', x, y]);
mixer.pause = async () => void calls.push(['pause']);
mixer.resume = async () => {
  calls.push(['resume']);
  interrupted.set(false);
};
const { releasePad } = mixer;
mixer.releasePad = (neutralAtS: number) => {
  calls.push(['releasePad']);
  releasePad.call(mixer, neutralAtS);
};

const TICK_S = 0.2;
const channel = new MessageChannel();
/** Lets everything that waits run once, without the pause that browsers add to timers. */
const turn = () =>
  new Promise((resolve) => {
    channel.port1.onmessage = resolve;
    channel.port2.postMessage(null);
  });

const stage = {
  calls,
  commands: () => mixer.commands.map(({ type }) => type),
  view: () => session.view(),
  async advance(seconds: number) {
    for (let left = seconds; left > 1e-9; left -= TICK_S) {
      mixer.timeS += Math.min(TICK_S, left);
      session.tick();
      await turn();
    }
  },
  /** Moves the clock until the session is in `phase`, and `seconds` further. */
  async until(phase: string, seconds = 0) {
    for (let i = 0; session.view().phase !== phase; i++) {
      if (i > 5000) throw new Error(`never reached ${phase}`);
      await stage.advance(TICK_S);
    }
    await stage.advance(seconds);
  },
  interrupt: () => interrupted.set(true),
  deliver: (id: string) => {
    held.delete(id);
    waiting.get(id)?.();
  },
  goOnline: () => (online = true),
};
export type Stage = typeof stage;
Object.assign(window, { stage });

mount(App, {
  target: document.getElementById('app')!,
  props: { session, studio: null, interrupted },
});
