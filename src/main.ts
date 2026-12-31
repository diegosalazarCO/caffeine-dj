// Composition root: the only file that knows every layer. It builds the adapters
// and hands them to the UI; nothing imports it.
import { mount } from 'svelte';
import { get, writable } from 'svelte/store';
import { Booth, HeldSource } from './app/booth.ts';
import { Broadcast } from './app/broadcast.ts';
import { DEMO_OPTIONS, NO_NIGHTS } from './app/demo.ts';
import { Session } from './app/session.ts';
import { STUDIO_OPTIONS, StudioWatch } from './app/studio.ts';
import { WRONG_BROWSER } from './app/view.ts';
import { canMakeSound } from './audio/engine.ts';
import { WebMixer } from './audio/web-mixer.ts';
import type { StudioStatus } from './core/bridge-api.ts';
import { createLockScreen } from './platform/lock-screen.ts';
import { createNights } from './platform/nights.ts';
import { createPlaybackGuard } from './platform/playback-guard.ts';
import { createSettings } from './platform/settings.ts';
import { DemoSource } from './sources/demo-source.ts';
import { KitSource } from './sources/kit-source.ts';
import { LibrarySource } from './sources/library-source.ts';
import { findStudio } from './sources/mode.ts';
import { padsOfDemo, padsOfMac } from './sources/pad-source.ts';
import App from './ui/App.svelte';

const TICK_MS = 100;
/** A Mac that answers sooner needs no words. */
const LOOKING_MS = 1000;

const target = document.getElementById('app');
if (!target) throw new Error('index.html has no #app element');
/** In the place of the app. */
const say = (words: string) => {
  target.className = 'text-only';
  target.textContent = words;
};
if (!canMakeSound()) {
  say(isSecureContext ? WRONG_BROWSER : 'Sound needs a secure address (https or localhost)');
  throw new Error('This browser has no Web Audio with worklets');
}

const interrupted = writable(false);
const ctx = new AudioContext({ sampleRate: 48_000 });
const mixer = new WebMixer(
  ctx,
  createPlaybackGuard(ctx, (now) => interrupted.set(now)),
  new KitSource(document.baseURI),
);
const looking = setTimeout(() => say('Looking for your Mac…'), LOOKING_MS);
const publicUrl = document.querySelector<HTMLLinkElement>('link[rel=canonical]')!.href;
const status = await findStudio(document.baseURI, publicUrl);
clearTimeout(looking);
target.className = target.textContent = '';
const { session, board, studio, broadcast, figure } = status ? openStudio(status) : openDemo();

const lockScreen = createLockScreen({
  play: () => void session.setPaused(false),
  pause: () => void session.setPaused(true),
  next: () => session.mixNext(),
});
session.subscribe(({ live, paused }) => lockScreen.show(live?.track ?? null, !paused));

mount(App, { target, props: { session, board, studio, broadcast, interrupted, figure } });
setInterval(() => {
  session.tick();
  studio?.tick();
}, TICK_MS);

function openDemo() {
  const source = new DemoSource(new URL('demo-manifest.json', document.baseURI).href);
  const held = new HeldSource(source);
  const booth = new Booth({
    mixer,
    session: new Session({ mixer, source: held }, DEMO_OPTIONS),
    held,
    player: mixer.loops,
    loops: padsOfDemo(document.baseURI),
    nights: NO_NIGHTS,
    random: Math.random,
    remixes: true,
    hidesMissing: true,
  });
  return {
    ...{ session: booth, board: booth, studio: null, broadcast: null },
    figure: writable<string>(),
  };
}

function openStudio(status: StudioStatus) {
  const source = new LibrarySource(document.baseURI);
  const settings = createSettings();
  const seed = Math.floor(Math.random() * 2 ** 32);
  const { figure: chosen, hasChosenDj, ...choices } = settings.load();
  const figure = writable(chosen);
  const options = { ...STUDIO_OPTIONS, ...choices, random: Math.random, seed };
  const held = new HeldSource(source);
  const booth = new Booth({
    mixer,
    session: new Session({ mixer, source: held }, options),
    held,
    player: mixer.loops,
    loops: padsOfMac(document.baseURI),
    nights: createNights(),
    random: Math.random,
    remixes: (hasChosenDj && choices.wish?.remixer?.on) ?? null,
  });
  const save = () => {
    const { choices, hasChosenDj } = booth;
    settings.save({ ...choices, hasChosenDj, figure: get(figure) });
  };
  booth.subscribe(save);
  figure.subscribe(save);
  const studio = new StudioWatch(
    source,
    status,
    () => booth.refresh().catch(console.error),
    () => performance.now() / 1000,
  );
  studio.subscribe(({ offline }) => offline && booth.lose());
  const broadcast = new Broadcast(mixer, source);
  addEventListener('pagehide', () => broadcast.stop());
  return { session: booth, board: booth, studio, broadcast, figure };
}
