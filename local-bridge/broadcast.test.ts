import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { decodeMono, startLiveMp3 } from '../shared/ffmpeg.ts';
import { Broadcast } from './broadcast.ts';
import { FakeMac } from './testing/fake-mac.ts';

// All of it works as always. Only what it returned can be looked up.
vi.mock('../shared/ffmpeg.ts', { spy: true });

let mac: FakeMac;
let broadcast: Broadcast;
vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  mac = new FakeMac();
  vi.stubEnv('PATH', mac.bin);
  broadcast = new Broadcast(0);
});
afterEach(() => {
  broadcast.stop();
  vi.unstubAllEnvs();
  mac.destroy();
});

/** In pieces, as a page sends them. */
function play(code: string) {
  const recording = readFileSync(mac.tone);
  for (let at = 0, number = 0; at < recording.length; at += 4000, number++) {
    const piece = recording.subarray(at, at + 4000);
    expect(broadcast.add(code, number, piece)).toBe(true);
    // The page did not hear that it arrived.
    expect(broadcast.add(code, number, piece)).toBe(true);
  }
}

it('turns what a page records into an MP3 for everybody who has the link, until it ends', async () => {
  const { code, link } = await broadcast.start();
  expect(link).toMatch(new RegExp(`^http://[\\d.]+:\\d+/${code}$`));
  expect(await (await fetch(link)).text()).toContain('Listen');

  const live = await fetch(`${link}.mp3`);
  expect(live.headers.get('content-type')).toBe('audio/mpeg');
  play(code);
  const reader = live.body!.getReader();
  const heard: Uint8Array[] = [];
  // Two seconds of the three. The last ones stay in the encoder until more comes.
  for (let bytes = 0; bytes < 48_000; bytes += heard.at(-1)!.length)
    heard.push((await reader.read()).value!);
  const file = path.join(mac.root, 'heard.mp3');
  writeFileSync(file, Buffer.concat(heard));
  const samples = decodeMono(file, 8000);
  expect(samples.length / 8000).toBeGreaterThan(1.9);
  expect(samples.slice(4000).some((sample) => Math.abs(sample) > 0.05)).toBe(true);

  broadcast.stop();
  while (!(await reader.read()).done);
  await expect(fetch(link)).rejects.toThrow();
  expect(broadcast.add(code, 99, Buffer.from('more'))).toBe(false);
});

it('gives nothing to somebody without the link, and a new broadcast ends the one before', async () => {
  const first = await broadcast.start();
  const { origin } = new URL(first.link);
  for (const target of ['/', '/api/crates', '/abc', `/${first.code}/..%2f`, '/index.html'])
    expect((await fetch(origin + target)).status).toBe(404);
  expect((await fetch(first.link, { method: 'POST' })).status).toBe(405);

  const second = await broadcast.start();
  expect(second.code).not.toBe(first.code);
  expect(broadcast.add(first.code, 0, Buffer.from('late'))).toBe(false);
});

it('ends quietly while somebody listens, whatever the encoder still had to say', async () => {
  const { link } = await broadcast.start();
  const live = await fetch(`${link}.mp3`);
  const encoder: ReturnType<typeof startLiveMp3> = vi
    .mocked(startLiveMp3)
    .mock.results.at(-1)!.value;
  broadcast.stop();
  // Writing to a listener who was told goodbye would end the whole studio, and here the test run.
  encoder.stdout.emit('data', Buffer.alloc(4000));
  expect((await live.arrayBuffer()).byteLength).toBe(0);
});

it('shows its page in the colours of the app, which it cannot read', () => {
  const coloursOf = (file: string) =>
    Object.fromEntries(
      [
        ...readFileSync(path.join(import.meta.dirname, file), 'utf8').matchAll(
          /(--[\w-]+): (#\w+);/g,
        ),
      ].map(([, name, colour]) => [name, colour]),
    );
  const palette = coloursOf('../src/ui/palette.css');
  const page = coloursOf('listen.html');
  expect(Object.keys(page)).toEqual(['--page', '--ink', '--cable', '--on-cable']);
  for (const [name, colour] of Object.entries(page)) expect(colour, name).toBe(palette[name]);
  expect(
    /name="theme-color" content="(#\w+)"/.exec(
      readFileSync(path.join(import.meta.dirname, 'listen.html'), 'utf8'),
    )?.[1],
  ).toBe(palette['--page']);
});
