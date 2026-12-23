// The launcher with stand-ins for npm, tailscale and caffeinate, on a copy of the app.
import { cpSync, existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { StudioStatus } from '../src/core/bridge-api.ts';
import { FakeMac, isRunning, renderTone } from './testing/fake-mac.ts';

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
  mac.install('open', log('open'));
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

const opened = () => log().match(/^open .*$/gm) ?? [];
const launcher = () => path.join(app, 'local-bridge/start-studio.sh');
const launch = () => mac.exec(launcher());
const log = () => readFileSync(path.join(mac.root, 'log'), 'utf8');
it('serves the studio, tells the phone where, and leaves nothing running after Ctrl-C', async () => {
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
  renderTone(path.join(crate, '1.webm'), 300);
  for (let copy = 2; copy <= 16; copy++)
    cpSync(path.join(crate, '1.webm'), path.join(crate, `${copy}.webm`));
  const studio = launch();
  await studio.sees(/Leave this window open/);
  const answer = await fetch(`http://127.0.0.1:${mac.port}/api/status.json`);
  expect(((await answer.json()) as StudioStatus).measuring).toMatchObject({ total: 16 });
  studio.ctrlC();
  const { text } = await studio.finished;
  expect(text).toContain('Listening to 16 songs.');
  expect(text).not.toMatch(/Could not|Done listening/);
});

it('leaves the browser alone when it is told to, and on a system that cannot open one', async () => {
  mac.link('env');
  const quiet = mac.exec('env', 'STUDIO_NO_OPEN=1', launcher());
  await quiet.sees(/Leave this window open/);
  quiet.ctrlC();
  await quiet.finished;
  expect(opened()).toEqual([]);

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
  studio.ctrlC();
  expect((await studio.finished).text).toContain(link);
});

it.each([
  ['answers everything', (res: ServerResponse) => void res.end('ok')],
  ['never answers', () => {}],
])('takes no other program on its port for the studio: one that %s', async (_, answer) => {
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
});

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
