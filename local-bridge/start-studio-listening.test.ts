// The launcher with songs in the library that nobody has measured yet.
import { cpSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { StudioStatus } from '../src/core/bridge-api.ts';
import { renderTone, type FakeMac } from './testing/fake-mac.ts';
import { prepareLauncher, type Launcher } from './testing/launcher.ts';

let mac: FakeMac;
let launch: Launcher['launch'];
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  ({ mac, launch } = prepareLauncher());
});
afterEach(() => mac.destroy());

it('says that it listens to the songs, and when it is done, only once for each', async () => {
  const crate = path.join(mac.library, 'House');
  mkdirSync(crate);
  cpSync(mac.tone, path.join(crate, 'Song.webm'));
  const first = launch();
  await first.sees(/Listening to 1 song\. You can play meanwhile\.[^]*Done listening\./);
  await first.sees(/Leave this window open/);
  first.ctrlC();
  await first.finished;
  const second = launch();
  await second.sees(/Leave this window open/);
  second.ctrlC();
  expect((await second.finished).text).not.toMatch(/listening/i);
});

it('stops in the middle of listening to the library, and blames no song for it', async () => {
  const crate = path.join(mac.library, 'House');
  mkdirSync(crate);
  // Each takes about a second to measure, nearly all of it thinking, which Ctrl-C ends at once.
  for (let song = 1; song <= 32; song++) renderTone(path.join(crate, `${song}.webm`), 20);
  const studio = launch();
  await studio.sees(/Leave this window open/);
  await studio.sees(/Listening to 32 songs/); // the server has counted them
  const answer = await fetch(`http://127.0.0.1:${mac.port}/api/status.json`);
  expect(((await answer.json()) as StudioStatus).measuring).toMatchObject({ total: 32 });
  studio.ctrlC();
  const { text } = await studio.finished;
  expect(text).toContain('Listening to 32 songs.');
  expect(text).not.toMatch(/Could not|Done listening/);
});
