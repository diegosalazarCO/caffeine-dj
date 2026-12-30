// The launcher when all goes well: the studio is served, the browser opens it, the phone gets its address.
import { readFileSync, utimesSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { isRunning, type FakeMac } from './testing/fake-mac.ts';
import { prepareLauncher, type Launcher } from './testing/launcher.ts';

let mac: FakeMac;
let app: string;
let launch: Launcher['launch'];
let log: Launcher['log'];
let opened: Launcher['opened'];
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  ({ mac, app, launch, log, opened } = prepareLauncher());
});
afterEach(() => mac.destroy());

it('serves the studio, tells the phone where, and leaves nothing running after Ctrl-C', async () => {
  delete mac.settings.STUDIO_SERVE_S; // as the owner starts it
  const studio = launch();
  await studio.sees(/Leave this window open/);
  const address = `http://127.0.0.1:${mac.port}`;
  expect(await (await fetch(`${address}/api/status.json`)).json()).toMatchObject({
    mode: 'studio',
  });
  expect(await (await fetch(address)).text()).toBe('the app');

  const page = `open http://localhost:${mac.port}/`;
  expect(opened()).toEqual([page]);
  const second = await launch().finished;
  expect(second.code).toBe(0);
  expect(second.text).toContain(`already running: http://localhost:${mac.port}/`);
  expect(opened()).toEqual([page, page]);

  studio.ctrlC();
  const { text } = await studio.finished;
  expect(text).toContain(`This Mac: http://localhost:${mac.port}/`);
  expect(text).toContain('iPhone:   https://studio.tail1.ts.net/');
  await expect(fetch(address)).rejects.toThrow();
  expect(isRunning(Number(readFileSync(path.join(mac.root, 'serve-pid'), 'utf8')))).toBe(false);
  const awake = Number(/caffeinate -i -w (\d+)/.exec(log())![1]);
  expect(isRunning(awake)).toBe(false);
  expect(log()).toContain('npm run --silent build');
  expect(log()).not.toContain('npm ci');
});

it('leaves the browser alone when it is told to, and on a system that cannot open one', async () => {
  mac.settings.STUDIO_NO_OPEN = '1';
  const quiet = launch();
  await quiet.sees(/Leave this window open/);
  quiet.ctrlC();
  await quiet.finished;
  expect(opened()).toEqual([]);
  delete mac.settings.STUDIO_NO_OPEN;

  mac.uninstall('open');
  const studio = launch();
  await studio.sees(/Leave this window open/);
  studio.ctrlC();
  expect((await studio.finished).text).not.toMatch(/not found/);
});

it("shows the link to follow when the phone's address is not switched on yet", async () => {
  const link = 'https://login.tailscale.com/f/serve?node=1';
  mac.install(
    'tailscale',
    `case "$1 $2" in
  "status --json") echo '{"BackendState":"Running","Self":{"DNSName":"studio.tail1.ts.net."}}' ;;
  "serve --yes") echo "Serve is not enabled on your tailnet. To enable, visit: ${link}"; exec sleep 1000 ;;
esac`,
  );
  const studio = launch();
  await studio.sees(/Leave this window open/);
  await studio.sees(/To enable, visit: https:\/\/login\.tailscale\.com\/f\/serve\?node=1/);
  studio.ctrlC();
  expect((await studio.finished).text).toContain(link);
});

it('works while Tailscale is disconnected, and installs packages that changed', async () => {
  mac.install('tailscale', `echo '{"BackendState":"Stopped"}'`);
  const later = new Date(Date.now() + 60_000);
  utimesSync(path.join(app, 'package-lock.json'), later, later);
  const studio = launch();
  await studio.sees(/Leave this window open/);
  studio.kill('SIGTERM');
  expect((await studio.finished).text).toContain('iPhone:   off');
  expect(log()).toContain('npm ci --ignore-scripts');
});
