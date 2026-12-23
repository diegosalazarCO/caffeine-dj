import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { analyseFile, analyseInBackground } from './analysis.ts';
import { FakeMac, renderTone } from './testing/fake-mac.ts';

let mac: FakeMac;
vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => (mac = new FakeMac()));
afterEach(() => mac.destroy());

it('leaves the server free to send music while it measures a track', async () => {
  const file = path.join(mac.root, 'song.webm');
  renderTone(file, 20);
  let served = 0;
  const serving = setInterval(() => served++, 5);
  const measured = await analyseInBackground(file, new AbortController().signal);
  clearInterval(serving);
  expect(served).toBeGreaterThan(5);
  expect(measured).toEqual(analyseFile(file));
});

it('gives up when it is told to stop', async () => {
  const file = path.join(mac.root, 'song.webm');
  renderTone(file, 300);
  const stopping = new AbortController();
  const measuring = analyseInBackground(file, stopping.signal);
  setTimeout(() => stopping.abort(), 200);
  await expect(measuring).rejects.toThrow(/Nothing came back/);
});
