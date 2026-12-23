// The launcher with stand-ins for npm, tailscale and caffeinate, on a copy of the app.
import { cpSync, existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FakeMac, isRunning } from './testing/fake-mac.ts';

const REPO = path.join(import.meta.dirname, '..');
let mac: FakeMac;
let app: string;
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  mac = new FakeMac();
  app = path.join(mac.root, 'app');
  for (const part of ['local-bridge', 'shared', 'src/core', 'package.json', 'package-lock.json'])
    cpSync(path.join(REPO, part), path.join(app, part), { recursive: true });
  mkdirSync(path.join(app, 'node_modules'));
  mkdirSync(path.join(app, 'dist/api'), { recursive: true });
  writeFileSync(path.join(app, 'dist/index.html'), 'the app');
  writeFileSync(path.join(app, 'dist/api/status.json'), '{"mode":"demo"}');

  for (const program of ['curl', 'dirname', 'grep', 'sleep']) mac.link(program);
  const log = (name: string) => `echo "${name} $*" >> "${mac.root}/log"`;
  mac.install('npm', log('npm'));
  mac.install(
    'caffeinate',
    `${log('caffeinate')}\nwhile kill -0 "$3" 2>/dev/null; do sleep 0.1; done`,
  );
  mac.install(
    'tailscale',
    `${log('tailscale')}
case "$1 $2" in
  "status --json") echo '{"BackendState":"Running","Self":{"DNSName":"studio.tail1.ts.net."}}' ;;
  "serve status") cat "${mac.root}/funnel" 2>/dev/null || echo '{}' ;;
  "serve --yes") echo $$ > "${mac.root}/serve-pid"; exec sleep 1000 ;;
esac`,
  );
});
afterEach(() => mac.destroy());

const launch = () => mac.exec(path.join(app, 'local-bridge/start-studio.sh'));
const log = () => readFileSync(path.join(mac.root, 'log'), 'utf8');
it('serves the studio, tells the phone where, and leaves nothing running after Ctrl-C', async () => {
  const studio = launch();
  await studio.sees(/Leave this window open/);
  const address = `http://127.0.0.1:${mac.port}`;
  expect(await (await fetch(`${address}/api/status.json`)).json()).toMatchObject({
    mode: 'studio',
  });
  expect(await (await fetch(address)).text()).toBe('the app');

  const second = await launch().finished;
  expect(second.code).toBe(1);
  expect(second.text).toContain('already running');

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

it('refuses to start while Funnel would publish the library', async () => {
  writeFileSync(path.join(mac.root, 'funnel'), '{"AllowFunnel":{"studio.tail1.ts.net:443":true}}');
  mac.link('cat');
  const { code, text } = await launch().finished;
  expect(code).toBe(1);
  expect(text).toContain('Funnel would publish your music');
  expect(existsSync(path.join(mac.root, 'serve-pid'))).toBe(false);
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
