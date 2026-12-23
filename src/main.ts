// Composition root: the only file that knows every layer. It builds the adapters
// and hands them to the UI; nothing imports it.
import { mount } from 'svelte';
import { writable } from 'svelte/store';
import { DEMO_OPTIONS } from './app/demo.ts';
import { Session } from './app/session.ts';
import { STUDIO_OPTIONS, StudioWatch } from './app/studio.ts';
import { WRONG_BROWSER } from './app/view.ts';
import { canMakeSound } from './audio/engine.ts';
import { WebMixer } from './audio/web-mixer.ts';
import { createLockScreen } from './platform/lock-screen.ts';
import { createPlaybackGuard } from './platform/playback-guard.ts';
import { createSettings } from './platform/settings.ts';
import { DemoSource } from './sources/demo-source.ts';
import { LibrarySource } from './sources/library-source.ts';
import { findMode } from './sources/mode.ts';
import App from './ui/App.svelte';

const TICK_MS = 100;

const target = document.getElementById('app');
if (!target) throw new Error('index.html has no #app element');
if (!canMakeSound()) {
  target.className = 'text-only';
  target.textContent = isSecureContext
    ? WRONG_BROWSER
    : 'Sound needs a secure address (https or localhost)';
  throw new Error('This browser has no Web Audio with worklets');
}

const interrupted = writable(false);
const ctx = new AudioContext({ sampleRate: 48_000 });
const mixer = new WebMixer(
  ctx,
  createPlaybackGuard(ctx, (now) => interrupted.set(now)),
);
const analyser = { analyse: () => Promise.reject(new Error('This song has not been analysed')) };
const mode = await findMode(document.baseURI);
const { session, studio } = mode === 'studio' ? openStudio() : openDemo();

const lockScreen = createLockScreen({
  play: () => void session.setPaused(false),
  pause: () => void session.setPaused(true),
  next: () => session.mixNext(),
});
session.subscribe(({ live, paused }) => lockScreen.show(live?.track ?? null, !paused));

mount(App, { target, props: { session, studio, interrupted } });
setInterval(() => {
  session.tick();
  studio?.tick();
}, TICK_MS);

function openDemo() {
  const source = new DemoSource(new URL('demo-manifest.json', document.baseURI).href);
  return { session: new Session({ mixer, source, analyser }, DEMO_OPTIONS), studio: null };
}

function openStudio() {
  const source = new LibrarySource(document.baseURI);
  const settings = createSettings();
  const options = { ...STUDIO_OPTIONS, ...settings.load(), random: Math.random };
  const session = new Session({ mixer, source, analyser }, options);
  session.subscribe(() => settings.save(session.choices));
  const studio = new StudioWatch(
    source,
    () => session.refresh().catch(console.error),
    () => performance.now() / 1000,
  );
  return { session, studio };
}
