// The launcher when it must not start a studio: one is running, the port is taken, or the Mac is not ready.
import { existsSync, writeFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { FakeMac } from './testing/fake-mac.ts';
import { prepareLauncher, type Launcher } from './testing/launcher.ts';

let mac: FakeMac;
let launch: Launcher['launch'];
let log: Launcher['log'];
let opened: Launcher['opened'];
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  ({ mac, launch, log, opened } = prepareLauncher());
});
afterEach(() => mac.destroy());

it.each([
  ['answers everything', (res: ServerResponse) => void res.end('ok'), {}],
  // The launcher asks three times, and waits two seconds each time when it is not told otherwise.
  ['never answers', () => {}, { STUDIO_ANSWER_S: '0.3' }],
])(
  'takes no other program on its port for the studio: one that %s',
  async (_, answer, patience) => {
    Object.assign(mac.settings, patience);
    const other = createServer((_req, res) => answer(res)).listen(mac.port, '127.0.0.1');
    try {
      const { code, text } = await launch().finished;
      expect(code).toBe(1);
      expect(text).toContain('another program uses its port');
      expect(text).not.toMatch(/This Mac|iPhone|Leave this window/);
      expect(opened()).toEqual([]);
      expect(log()).not.toContain('tailscale serve --yes');
    } finally {
      other.closeAllConnections();
      other.close();
    }
  },
);

it('opens the studio that was started while this one still prepared the app', async () => {
  const [preparing, prepared] = ['preparing', 'prepared'].map((name) => path.join(mac.root, name));
  mac.link('mkdir');
  // Only the first one to prepare the app takes long: until the other one runs.
  mac.install(
    'npm',
    `mkdir "${preparing}" 2>/dev/null || exit 0
while [ ! -e "${prepared}" ]; do sleep 0.1; done`,
  );
  const late = launch();
  await vi.waitFor(() => expect(existsSync(preparing!)).toBe(true), 10_000);
  const studio = launch();
  await studio.sees(/Leave this window open/);
  writeFileSync(prepared!, '');
  const { code, text } = await late.finished;
  expect(code).toBe(0);
  expect(text).toBe(`The studio is already running: http://localhost:${mac.port}/\n`);
  studio.ctrlC();
  await studio.finished;
});

it('says what to paste when ffmpeg is there and does not start', async () => {
  mac.install('ffprobe', 'exit 134');
  const { code, text } = await launch().finished;
  expect(code).toBe(1);
  expect(text).toContain('does not start. Paste: brew reinstall ffmpeg');
});

it('refuses to start while Funnel would publish the library', async () => {
  writeFileSync(path.join(mac.root, 'funnel'), '{"AllowFunnel":{"studio.tail1.ts.net:443":true}}');
  mac.link('cat');
  const { code, text } = await launch().finished;
  expect(code).toBe(1);
  expect(text).toContain('Funnel would publish your music');
  expect(existsSync(path.join(mac.root, 'serve-pid'))).toBe(false);
});
