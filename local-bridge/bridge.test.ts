import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { truncateSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Crate, StudioStatus } from '../src/core/bridge-api.ts';
import { createBridge } from './bridge.ts';
import { acquireLock } from './lock.ts';
import { measureUnknown } from './measure.ts';
import { StudioSync } from './studio-sync.ts';
import { FakeMac, renderTone, track } from './testing/fake-mac.ts';

const LINK = 'https://music.youtube.com/playlist?list=PL1';
let mac: FakeMac;
let server: Server;
let sync: StudioSync;
vi.setConfig({ testTimeout: 30_000 });

beforeEach(async () => {
  mac = new FakeMac();
  vi.stubEnv('PATH', mac.bin);
  const site = path.join(mac.root, 'site');
  mkdirSync(path.join(site, 'api'), { recursive: true });
  writeFileSync(path.join(site, 'index.html'), '<h1>caffeine-dj</h1>');
  writeFileSync(path.join(site, 'api/status.json'), '{"mode":"demo"}');
  writeFileSync(path.join(mac.root, 'secret.txt'), 'secret');
  const crate = path.join(mac.library, 'Años 80');
  mkdirSync(crate);
  renderTone(path.join(crate, 'Song [1].webm'), 3, { title: 'A / Song', artist: 'Someone' });
  writeFileSync(path.join(crate, 'Song [1].jpg'), 'a picture');
  writeFileSync(path.join(crate, '._Song [1].webm'), 'Finder');
  symlinkSync(path.join(mac.root, 'secret.txt'), path.join(crate, 'link.mp3'));
  symlinkSync('/etc', path.join(mac.library, 'etc'));

  sync = new StudioSync(mac.library, mac.port - 1);
  const { port, library } = mac;
  server = createBridge({ library, site, port, tailscaleHost: 'Studio.tail1.ts.net', sync });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
});
afterEach(async () => {
  await sync.stop();
  server.close();
  server.closeAllConnections();
  vi.unstubAllEnvs();
  mac.destroy();
});

interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
  json: any;
}

/** `fetch` refuses to set `Host`, and tidies up paths like `/../x`. */
function ask(target: string, headers: Record<string, string> = {}, post?: string, method?: string) {
  return new Promise<Answer>((resolve, reject) => {
    const req = request({
      ...{ host: '127.0.0.1', port: mac.port, path: target },
      ...{ method: method ?? (post === undefined ? 'GET' : 'POST') },
      headers: { host: `localhost:${mac.port}`, ...headers },
    });
    req.on('error', reject).on('response', async (res) => {
      const body = Buffer.concat(await res.toArray());
      const isJson = res.headers['content-type'] === 'application/json';
      resolve({
        ...{ status: res.statusCode!, headers: res.headers, body },
        json: isJson && body.length ? JSON.parse(body.toString()) : null,
      });
    });
    req.end(post);
  });
}

const crates = async (): Promise<Crate[]> => (await ask('/api/crates')).json;
const firstTrack = async () => (await crates())[0]!.tracks[0]!;

describe('reading', () => {
  it('says studio, although the built site has a status file that says demo', async () => {
    const { json, headers } = await ask('/api/status.json');
    const status: StudioStatus = json;
    expect(status).toMatchObject({ mode: 'studio', limitBytes: 20_000_000_000, sync: null });
    expect(status.usedBytes).toBeGreaterThan(10_000);
    expect(headers['cache-control']).toBe('no-store');
  });

  it('lists crates without a path, before and after the files are measured', async () => {
    const before = await crates();
    expect(before.map(({ name }) => name)).toEqual(['Años 80']);
    expect(before[0]!.tracks).toEqual([
      { id: expect.any(String), title: 'Song', hasCover: true, profile: null },
    ]);
    await measureUnknown(mac.library, new AbortController().signal);
    const [after] = (await crates())[0]!.tracks;
    expect(after).toMatchObject({ id: before[0]!.tracks[0]!.id, title: 'A / Song' });
    expect(after).toMatchObject({ artist: 'Someone', profile: { grid: { confidence: 0 } } });
    expect(after!.profile!.integratedLufs).toBeCloseTo(-18.8, 0);
    expect(JSON.stringify(await crates())).not.toContain(mac.root);
  });

  it('gives a track the id the skill describes, whatever form its accents have', async () => {
    const hash = createHash('sha256').update('A\u00f1os 80/Song [1].webm').digest('base64url');
    renameSync(path.join(mac.library, 'A\u00f1os 80'), path.join(mac.library, 'An\u0303os 80'));
    expect((await firstTrack()).id).toBe(hash.slice(0, 16));
  });

  it('streams a track whole and in pieces', async () => {
    const { id } = await firstTrack();
    const file = readFileSync(path.join(mac.library, 'Años 80/Song [1].webm'));
    const whole = await ask(`/api/tracks/${id}`);
    expect(whole).toMatchObject({ status: 200, headers: { 'content-type': 'audio/webm' } });
    expect(whole.body.equals(file)).toBe(true);

    const piece = await ask(`/api/tracks/${id}`, { range: 'bytes=100-199' });
    expect(piece.status).toBe(206);
    expect(piece.headers['content-range']).toBe(`bytes 100-199/${file.length}`);
    expect(piece.body.equals(file.subarray(100, 200))).toBe(true);

    const etag = whole.headers.etag!;
    const url = `/api/tracks/${id}`;
    expect((await ask(url, { range: `bytes=${file.length}-` })).status).toBe(416);
    expect((await ask(url, { 'if-none-match': etag })).status).toBe(304);
    expect((await ask(url, { range: 'bytes=0-1', 'if-range': '"old"' })).status).toBe(200);
    const head = await ask(url, { range: 'bytes=0-1' }, undefined, 'HEAD');
    expect(head).toMatchObject({ status: 200, body: Buffer.alloc(0) });
    expect(head.headers['content-length']).toBe(String(file.length));
  });

  it('sends the cover, and 404 for one that is not there or a track that went away', async () => {
    const { id } = await firstTrack();
    expect(String((await ask(`/api/tracks/${id}/cover`)).body)).toBe('a picture');
    rmSync(path.join(mac.library, 'Años 80/Song [1].jpg'));
    expect((await ask(`/api/tracks/${id}/cover`)).status).toBe(404);
    rmSync(path.join(mac.library, 'Años 80/Song [1].webm'));
    expect((await ask(`/api/tracks/${id}`)).status).toBe(404);
  });

  it('closes the file when a phone hangs up in the middle of a song', async () => {
    const { id } = await firstTrack();
    truncateSync(path.join(mac.library, 'Años 80/Song [1].webm'), 50_000_000);
    const openFiles = () => readdirSync('/dev/fd').length;
    await ask('/api/status.json');
    const before = openFiles();
    for (let i = 0; i < 20; i++) {
      const headers = { host: `localhost:${mac.port}` };
      const req = request({ port: mac.port, path: `/api/tracks/${id}`, headers, agent: false });
      req.on('error', () => {}).end();
      const [res] = await once(req, 'response');
      await once(res, 'data');
      req.destroy();
    }
    await sleep(300);
    expect(openFiles()).toBeLessThanOrEqual(before + 2);
  });
});

describe('the site', () => {
  it('serves the page so that no other site can frame it or read it', async () => {
    const page = await ask('/');
    expect(String(page.body)).toBe('<h1>caffeine-dj</h1>');
    expect(page.headers).toMatchObject({
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': "frame-ancestors 'none'",
      'x-content-type-options': 'nosniff',
      'cross-origin-resource-policy': 'same-origin',
    });
  });

  it.each([
    ...['/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/api/../../secret.txt'],
    ...['/api/tracks/../../secret.txt', '/%00', '/%zz', '/api/tracks/..%2f..%2fsecret'],
    ...['//etc/passwd', '/nothing', '/api/nothing', '/api/tracks/AAAAAAAAAAAAAAAA'],
    `/${'a'.repeat(400)}`,
  ])('gives nothing away for %s', async (target) => {
    const { status, body } = await ask(target);
    expect([400, 404]).toContain(status);
    expect(String(body)).not.toContain('secret');
  });

  it('answers the phone, and nobody who comes under another name', async () => {
    expect((await ask('/api/crates', { host: 'studio.tail1.ts.net' })).status).toBe(200);
    expect((await ask('/api/crates', { host: `evil.test:${mac.port}` })).status).toBe(421);
    expect((await ask('/', { 'tailscale-funnel-request': '?1' })).status).toBe(403);
  });
});

describe('POST api/sync', () => {
  const start = (body: unknown, headers: Record<string, string> = {}) => {
    const origin = `http://localhost:${mac.port}`;
    const all = { origin, 'content-type': 'application/json', ...headers };
    return ask('/api/sync', all, typeof body === 'string' ? body : JSON.stringify(body));
  };
  const status = async () => ((await ask('/api/status.json')).json as StudioStatus).sync;

  it('downloads a playlist while the page watches, and refuses a second one', async () => {
    mac.playlist({ title: 'x', tracks: [track('1'), track('2')], downloadMs: 300 });
    expect((await start({ url: LINK, crate: 'New' })).status).toBe(202);
    const second = await start({ url: LINK, crate: 'New' });
    expect(second.status).toBe(409);
    expect(second.json.error).toMatch(/^Another sync is running/);
    await vi.waitFor(async () => expect(await status()).toMatchObject({ done: 1, total: 2 }), 5000);
    await vi.waitFor(async () => expect((await status())!.state).toBe('finished'), 5000);
    expect((await status())!.message).toBe('2 added');
    expect((await crates()).map(({ name }) => name)).toEqual(['Años 80', 'New']);
  });

  it('says what to do when yt-dlp itself breaks', async () => {
    mac.playlist({ title: 'x', tracks: [track('1')], crash: 2 });
    await start({ url: LINK, crate: 'New' });
    await vi.waitFor(async () => expect((await status())!.state).toBe('failed'), 5000);
    expect((await status())!.message).toMatch(/^0 added, 1 not reached\. .*brew upgrade yt-dlp$/s);
  });

  it('says a sync from the terminal is running', async () => {
    const release = await acquireLock(mac.port - 1);
    expect((await start({ url: LINK, crate: 'New' })).status).toBe(409);
    await release!();
  });

  it.each([
    [{ url: 'https://open.spotify.com/playlist/1', crate: 'A' }, /Spotify/],
    [{ url: LINK, crate: '../../x' }, /crate name/],
    [{ url: LINK }, /link and a crate/],
    ['not json', /link and a crate/],
    [`{"url":"${'x'.repeat(5000)}","crate":"A"}`, /link and a crate/],
  ])('refuses %j with a sentence', async (body, message) => {
    const { status, json } = await start(body);
    expect(status).toBe(400);
    expect(json.error).toMatch(message);
    expect(mac.ytDlpLog()).toEqual([]);
  });

  it('starts nothing for the phone, another site or a form', async () => {
    const body = { url: LINK, crate: 'A' };
    const phone = { host: 'studio.tail1.ts.net', origin: 'https://studio.tail1.ts.net' };
    expect(await start(body, phone)).toMatchObject({
      status: 403,
      json: { error: 'Downloads can only be started on the Mac itself.' },
    });
    expect((await start(body, { 'x-forwarded-for': '100.64.0.2' })).status).toBe(403);
    expect((await start(body, { origin: 'https://evil.test' })).status).toBe(403);
    expect((await start(body, { 'content-type': 'text/plain' })).status).toBe(415);
    expect(mac.ytDlpLog()).toEqual([]);
  });
});
