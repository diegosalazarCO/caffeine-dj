import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { truncateSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANALYSER_VERSION } from '../src/core/analysis.ts';
import type { Crate, StudioStatus } from '../src/core/bridge-api.ts';
import { profileOf } from '../src/core/profile.ts';
import type { TrackAnalysis } from '../src/core/track.ts';
import { createBridge } from './bridge.ts';
import { acquireLock } from './lock.ts';
import { Measurer } from './measure.ts';
import { savePlaylistUrl } from './saved-playlist.ts';
import { StudioSync } from './studio-sync.ts';
import { FakeMac, renderTone, track } from './testing/fake-mac.ts';
import { writePads } from './testing/fake-pads.ts';

const LINK = 'https://music.youtube.com/playlist?list=PL1';
let mac: FakeMac;
let server: Server;
let sync: StudioSync;
let measurer: Measurer;
let stopping: AbortController;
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

  stopping = new AbortController();
  measurer = new Measurer(mac.library, stopping.signal);
  sync = new StudioSync(mac.library, measurer, mac.port - 1);
  const { port, library } = mac;
  const tailscaleHost = 'Studio.tail1.ts.net';
  server = createBridge({
    ...{ library, site, port, tailscaleHost, broadcastPort: 0, sync, measurer },
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
});
afterEach(async () => {
  stopping.abort();
  await sync.stop();
  await measurer.measureUnknown([]);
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

const unpack = (body: Buffer, headers: IncomingHttpHeaders) =>
  String(headers['content-encoding'] === 'gzip' ? gunzipSync(body) : body);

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
        json: isJson && body.length ? JSON.parse(unpack(body, res.headers)) : null,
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
    expect(status).toMatchObject({ mode: 'studio', limitBytes: 40_000_000_000, sync: null });
    expect(status.usedBytes).toBeGreaterThan(10_000);
    expect(headers['cache-control']).toBe('private, no-cache');
  });

  it('lists crates without a path, before and after the files are measured', async () => {
    const before = await crates();
    expect(before.map(({ name }) => name)).toEqual(['Años 80']);
    expect(before[0]!.tracks).toEqual([
      { id: expect.any(String), songId: '1', title: 'Song', hasCover: true, profile: null },
    ]);
    await measurer.measureUnknown();
    const [after] = (await crates())[0]!.tracks;
    expect(after).toMatchObject({ id: before[0]!.tracks[0]!.id, title: 'A / Song' });
    expect(after).toMatchObject({ artist: 'Someone', profile: { grid: { confidence: 0 } } });
    expect(after!.profile!.integratedLufs).toBeCloseTo(-18.8, 0);
    expect(JSON.stringify(await crates())).not.toContain(mac.root);
  });

  it('gives songs a clean name, and tells a Mix from a playlist', async () => {
    const save = (crate: string, url: string) => {
      mkdirSync(path.join(mac.library, crate));
      return savePlaylistUrl(path.join(mac.library, crate), url);
    };
    await save('Mix', 'https://www.youtube.com/watch?v=abcdefghijk&list=RDabcdefghijk');
    await save('Own', LINK);
    writeFileSync(
      path.join(mac.library, 'Own', 'The Band - The Song (Official Video) [2].webm'),
      '',
    );
    const [, mix, own] = await crates();
    expect(mix).toMatchObject({ name: 'Mix', isMix: true });
    expect(own).not.toHaveProperty('isMix');
    expect(own!.tracks[0]).toMatchObject({ title: 'The Song', artist: 'The Band' });
  });

  it('learns from the other songs who is a musician', async () => {
    const crate = path.join(mac.library, 'Film');
    mkdirSync(crate);
    writeFileSync(path.join(crate, 'The Song - Someone [2].webm'), '');
    const name = async () => (await crates()).find((one) => one.name === 'Film')!.tracks[0];
    expect(await name()).toMatchObject({ title: 'Someone', artist: 'The Song' });
    await measurer.measureUnknown();
    expect(await name()).toMatchObject({ title: 'The Song', artist: 'Someone' });
  });

  it('takes no song for a musician because a remix names it as one of its own', async () => {
    const [crate, remix] = ['Rock', 'Remix - Metal'].map((name) => path.join(mac.library, name));
    mkdirSync(crate!);
    mkdirSync(remix!);
    writeFileSync(path.join(crate!, 'The Band - The Song [2].webm'), '');
    renderTone(path.join(remix!, '01 Metal, part 1.webm'), 3, {
      title: 'Metal, part 1',
      artist: 'The Song, Another Song',
    });
    await measurer.measureUnknown();
    const named = (await crates()).map(({ name, tracks }) => [name, tracks[0]]);
    expect(Object.fromEntries(named)).toMatchObject({
      Rock: { title: 'The Song', artist: 'The Band' },
      'Remix - Metal': { title: 'Metal, part 1', artist: 'The Song, Another Song' },
    });
  });

  it('measures a song on the spot when somebody wants to hear it, and only once', async () => {
    const { id } = await firstTrack();
    const url = `/api/tracks/${id}/analysis`;
    const [first, second] = await Promise.all([ask(url), ask(url)]);
    expect(first.status).toBe(200);
    const analysis: TrackAnalysis = first.json;
    expect(analysis).toMatchObject({ version: ANALYSER_VERSION, grid: { beatsPerBar: 4 } });
    expect(analysis.integratedLufs).toBeCloseTo(-18.8, 0);
    expect(analysis.samplePeakDb).toBeCloseTo(-18, 0);
    expect(second.json).toEqual(analysis);
    expect((await firstTrack()).profile).toEqual(profileOf(analysis));

    // Known by now, so nothing starts any more.
    mac.install('ffprobe', 'exit 1');
    expect((await ask(url)).json).toEqual(analysis);
  });

  it('sends the list again only when it has changed, and compressed', async () => {
    const crate = path.join(mac.library, 'Años 80');
    for (let i = 2; i < 30; i++) writeFileSync(path.join(crate, `Song [${i}].mp3`), 'not measured');
    const plain = await ask('/api/crates');
    const zipped = await ask('/api/crates', { 'accept-encoding': 'gzip, deflate, br' });
    expect(plain.headers['content-encoding']).toBeUndefined();
    expect(zipped.headers).toMatchObject({ 'content-encoding': 'gzip', vary: 'Accept-Encoding' });
    expect(zipped.json).toEqual(plain.json);
    expect(zipped.body.length).toBeLessThan(plain.body.length / 2);

    const known = { 'if-none-match': plain.headers.etag! };
    expect(await ask('/api/crates', known)).toMatchObject({ status: 304, body: Buffer.alloc(0) });
    writeFileSync(path.join(crate, 'By hand.mp3'), 'not measured');
    const changed = await ask('/api/crates', known);
    expect(changed.status).toBe(200);
    expect(changed.json[0].tracks[0]).toMatchObject({ title: 'By hand' });
    expect(changed.json[0].tracks[0].songId).toBeUndefined();
  });

  it('says so when a song cannot be read, or is not there', async () => {
    writeFileSync(path.join(mac.library, 'Años 80', 'Broken.mp3'), 'not audio');
    const { id } = (await crates())[0]!.tracks[0]!;
    const { status, json } = await ask(`/api/tracks/${id}/analysis`);
    expect(status).toBe(422);
    expect(json.error).toBe('The Mac cannot read this song. Its file may be damaged.');
    rmSync(path.join(mac.library, 'Años 80', 'Broken.mp3'));
    expect((await ask(`/api/tracks/${id}/analysis`)).status).toBe(404);
  });

  it('tells how far the measuring is', async () => {
    const measuring = async () => ((await ask('/api/status.json')).json as StudioStatus).measuring;
    expect(await measuring()).toBeNull();
    const pass = measurer.measureUnknown();
    await vi.waitFor(async () => expect(await measuring()).toEqual({ done: 0, total: 1 }));
    await pass;
    expect(await measuring()).toBeNull();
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

  it('follows no link, not even one that took the place of a song it has listed', async () => {
    const { id } = await firstTrack();
    for (const [name, part] of [
      ['Song [1].jpg', '/cover'],
      ['Song [1].webm', ''],
    ] as const) {
      const file = path.join(mac.library, 'Años 80', name);
      rmSync(file);
      symlinkSync(path.join(mac.root, 'secret.txt'), file);
      expect((await ask(`/api/tracks/${id}${part}`)).status).toBe(404);
    }
  });

  it('says so in a sentence when the music folder goes away, and works again when it is back', async () => {
    const errors = vi.spyOn(console, 'error');
    const elsewhere = path.join(mac.root, 'elsewhere');
    renameSync(mac.library, elsewhere);
    const error = 'Cannot open the music folder. Was it moved, or is its disk not connected?';
    expect(await ask('/api/crates')).toMatchObject({ status: 500, json: { error } });
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
    renameSync(elsewhere, mac.library);
    expect(await crates()).toHaveLength(1);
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

describe('the loops of the live Remixer', () => {
  const FOR_GOOD = 'private, max-age=31536000, immutable';
  const ASKS_EACH_TIME = 'private, no-cache';
  const soundFile = (id: string) => path.join(mac.library, '.pads-3', `${id}.webm`);

  it('are null without a pack, which is not an error', async () => {
    const { status, headers, json, body } = await ask('/api/pads');
    expect([status, json, String(body)]).toEqual([200, null, 'null']);
    expect(headers).toMatchObject({ 'content-type': 'application/json' });
    expect((await ask('/api/pads/AAAAAAAAAAAAAAAA')).status).toBe(404);
  });

  it('come with the pack, which is sent again only when it has changed', async () => {
    const pack = writePads(mac.library);
    const first = await ask('/api/pads', { 'accept-encoding': 'gzip' });
    expect(first).toMatchObject({ status: 200, headers: { 'cache-control': ASKS_EACH_TIME } });
    expect(first.json).toEqual(pack);
    expect(JSON.stringify(first.json)).not.toContain(mac.root);
    const known = { 'if-none-match': first.headers.etag! };
    expect(await ask('/api/pads', known)).toMatchObject({ status: 304, body: Buffer.alloc(0) });

    rmSync(path.join(mac.library, '.pads-3'), { recursive: true });
    const other = writePads(mac.library, { seed: 2 });
    expect(await ask('/api/pads', known)).toMatchObject({ status: 200, json: other });
  });

  it('stay in the browser for good, while a song is asked for each time', async () => {
    const { loops, effects } = writePads(mac.library);
    for (const { id } of [loops[0]!, effects[0]!]) {
      const { status, headers, body } = await ask(`/api/pads/${id}`);
      expect([status, String(body)]).toEqual([200, `the sound of ${id}`]);
      expect(headers).toMatchObject({ 'content-type': 'audio/webm', 'cache-control': FOR_GOOD });
      const same = await ask(`/api/pads/${id}`, { 'if-none-match': headers.etag! });
      expect(same).toMatchObject({ status: 304, headers: { 'cache-control': FOR_GOOD } });
    }
    const song = await firstTrack();
    for (const part of ['', '/cover', '/analysis'])
      expect(await ask(`/api/tracks/${song.id}${part}`)).toMatchObject({
        ...{ status: 200, headers: { 'cache-control': ASKS_EACH_TIME } },
      });
  });

  it('are found only by an id of the pack, and never through a path or a link', async () => {
    const [loop, gone, link] = writePads(mac.library).loops.map(({ id }) => id);
    writeFileSync(soundFile('AAAAAAAAAAAAAAAA'), 'a secret that the pack does not list');
    rmSync(soundFile(gone!));
    rmSync(soundFile(link!));
    symlinkSync(path.join(mac.root, 'secret.txt'), soundFile(link!));
    const song = await firstTrack();
    for (const target of [
      ...['AAAAAAAAAAAAAAAA', gone, link, song.id].map((id) => `/api/pads/${id}`),
      ...['pack.json', '..%2f..%2fsecret.txt', '../../secret.txt', '', '%00', `${loop}.webm`].map(
        (id) => `/api/pads/${id}`,
      ),
      ...[`/api/pads/${loop}/`, `/api/pads/${loop}/analysis`, `/api/pads/..%2f.pads-3%2f${loop}`],
      ...[`/api/pads-3/${loop}`, '/api/pads-3', '/api/.pads-3', '/.pads-3/pack.json'],
      // A loop is no song.
      ...[`/api/tracks/${loop}`, `/api/tracks/${loop}/cover`],
    ]) {
      const { status, headers, body } = await ask(target);
      expect([target, status === 404 || status === 400]).toEqual([target, true]);
      expect(String(body)).not.toContain('secret');
      // Or the browser would remember for a year that a loop is missing.
      expect(headers['cache-control'] ?? '').not.toContain('immutable');
    }
    expect((await ask(`/api/pads/${loop}`)).status).toBe(200);
  });

  it.each([
    ['is still being written', '.pads-3-new'],
    ['is of the first version', '.pads'],
    ['is of the second version', '.pads-2'],
  ])('are not served from a pack that %s', async (_, folder) => {
    const { id } = writePads(mac.library, { folder }).loops[0]!;
    const targets = [
      ...[`/api/pads/${id}`, `/api/pads/..%2f${folder}%2f${id}`, `/api/tracks/${id}`],
      ...[`/api/${folder}`, `/api/${folder}/${id}`],
      ...[`/${folder}/pack.json`, `/${folder}/${id}.webm`],
    ];
    const statuses = async () =>
      Promise.all(targets.map(async (target) => (await ask(target)).status));
    expect((await ask('/api/pads')).json).toBeNull();
    expect(await statuses()).toEqual(targets.map(() => 404));
    // Nor while another one is in use.
    const other = writePads(mac.library, { seed: 2 });
    expect((await ask('/api/pads')).json).toEqual(other);
    expect(await statuses()).toEqual(targets.map(() => 404));
    expect((await crates()).map(({ name }) => name)).toEqual(['Años 80']);
  });

  it('go to the phone, and to nobody who comes under another name', async () => {
    const { id } = writePads(mac.library).loops[0]!;
    for (const target of ['/api/pads', `/api/pads/${id}`]) {
      expect((await ask(target, { host: 'studio.tail1.ts.net' })).status).toBe(200);
      expect((await ask(target, { host: `evil.test:${mac.port}` })).status).toBe(421);
      expect((await ask(target, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
      expect((await ask(target, { 'tailscale-funnel-request': '?1' })).status).toBe(403);
      const headers = {
        origin: `http://localhost:${mac.port}`,
        'content-type': 'application/json',
      };
      expect((await ask(target, headers, '{}')).status).toBe(405);
    }
  });

  it('are away for a while, not missing, when the whole music folder is', async () => {
    const { id } = writePads(mac.library).loops[0]!;
    const elsewhere = path.join(mac.root, 'elsewhere');
    renameSync(mac.library, elsewhere);
    const error = 'Cannot open the music folder. Was it moved, or is its disk not connected?';
    for (const target of ['/api/pads', `/api/pads/${id}`])
      expect(await ask(target)).toMatchObject({ status: 500, json: { error } });
    renameSync(elsewhere, mac.library);
    expect((await ask(`/api/pads/${id}`)).status).toBe(200);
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
    ...['/api/tracks/AAAAAAAAAAAAAAAA/analysis', '/api/tracks/..%2f..%2fsecret/analysis'],
    `/${'a'.repeat(400)}`,
  ])('gives nothing away for %s', async (target) => {
    const { status, body } = await ask(target);
    expect([400, 404]).toContain(status);
    expect(String(body)).not.toContain('secret');
  });

  it('answers the phone, and nobody who comes under another name', async () => {
    const analysis = `/api/tracks/${(await firstTrack()).id}/analysis`;
    for (const target of ['/api/crates', analysis]) {
      expect((await ask(target, { host: 'studio.tail1.ts.net' })).status).toBe(200);
      expect((await ask(target, { host: `evil.test:${mac.port}` })).status).toBe(421);
      expect((await ask(target, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    }
    expect((await ask('/', { 'tailscale-funnel-request': '?1' })).status).toBe(403);
  });
});

it('lets only the Mac itself start a download, and tells the others', async () => {
  const maySync = async (headers: Record<string, string>) =>
    ((await ask('/api/status.json', headers)).json as StudioStatus).maySync;
  expect(await maySync({})).toBe(true);
  expect(await maySync({ host: `127.0.0.1:${mac.port}` })).toBe(true);
  expect(await maySync({ host: 'studio.tail1.ts.net' })).toBe(false);
  // A phone that claims to be the Mac. Tailscale adds who it forwards for.
  expect(await maySync({ 'x-forwarded-for': '100.64.0.2' })).toBe(false);
});

describe('POST api/sync', () => {
  const start = (body: unknown, headers: Record<string, string> = {}) => {
    const origin = `http://localhost:${mac.port}`;
    const all = { origin, 'content-type': 'application/json', ...headers };
    return ask('/api/sync', all, typeof body === 'string' ? body : JSON.stringify(body));
  };
  const status = async () => ((await ask('/api/status.json')).json as StudioStatus).sync;

  it('downloads a playlist while the page watches, and refuses a second one', async () => {
    mac.playlist({ title: 'x', tracks: [track('2'), track('3')], downloadMs: 300 });
    expect((await start({ url: LINK, crate: 'New' })).status).toBe(202);
    const second = await start({ url: LINK, crate: 'New' });
    expect(second.status).toBe(409);
    expect(second.json.error).toMatch(/^Another sync is running/);
    await vi.waitFor(async () => expect(await status()).toMatchObject({ done: 1, total: 2 }), 5000);
    await vi.waitFor(async () => expect((await status())!.state).toBe('finished'), 5000);
    expect((await status())!.message).toBe('2 added');
    expect((await crates()).map(({ name }) => name)).toEqual(['Años 80', 'New']);
  });

  const finished = () =>
    vi.waitFor(async () => expect((await status())!.state).not.toBe('running'), 10_000);

  it('answers before it knows the playlist, and names the crate after it', async () => {
    mac.playlist({ title: 'Fiesta 🔥', tracks: [track('2')] });
    expect((await start({ url: LINK })).status).toBe(202);
    expect(await status()).toMatchObject({ crate: null, state: 'running', total: 0 });
    await finished();
    expect(await status()).toMatchObject({ crate: 'Fiesta', state: 'finished', total: 1 });

    // Another playlist with the same title, and then the first one again.
    mac.playlist({ title: 'Fiesta 🔥', tracks: [track('3')] });
    await start({ url: `${LINK}0` });
    await finished();
    mac.playlist({ title: 'Fiesta 🔥', tracks: [track('2'), track('4')] });
    await start({ url: `${LINK}&si=shared` });
    await finished();
    expect(await status()).toMatchObject({ crate: 'Fiesta', done: 2, total: 2 });
    const filled = (await crates()).slice(1);
    expect(filled.map(({ name, playlistUrl }) => [name, playlistUrl])).toEqual([
      ['Fiesta', `${LINK}&si=shared`],
      ['Fiesta 2', `${LINK}0`],
    ]);
    expect(filled.map(({ tracks }) => tracks.length)).toEqual([2, 1]);
  });

  it('gets new songs for a crate the owner gave any name in Finder', async () => {
    mac.playlist({ title: 'Rock', tracks: [track('2')] });
    await start({ url: LINK });
    await finished();
    renameSync(path.join(mac.library, 'Rock'), path.join(mac.library, 'Metal!'));
    // The button sends the crate's name. A pasted link comes without.
    for (const [crate, id] of [
      ['Metal!', '3'],
      [undefined, '4'],
    ] as const) {
      mac.playlist({ title: 'Rock', tracks: [track('2'), track(id)] });
      expect((await start({ url: LINK, crate })).status).toBe(202);
      await finished();
      expect(await status()).toMatchObject({ crate: 'Metal!', state: 'finished' });
    }
    expect((await crates()).map(({ name, tracks }) => [name, tracks.length])).toEqual([
      ['Años 80', 1],
      ['Metal!', 3],
    ]);
  });

  it('says what to paste when ffmpeg is there and does not start', async () => {
    mac.install('ffprobe', 'echo "dyld: Library not loaded" >&2; exit 134');
    await start({ url: LINK });
    await finished();
    expect((await status())!.message).toMatch(/does not start.*brew reinstall ffmpeg/s);
    expect(mac.ytDlpLog()).toEqual([]);
  });

  it('says why a playlist did not open', async () => {
    const listError = '[youtube:tab] PL1: YouTube said: The playlist does not exist.';
    mac.playlist({ title: 'x', tracks: [], listError });
    expect((await start({ url: LINK })).status).toBe(202);
    await finished();
    expect(await status()).toMatchObject({ crate: null, state: 'failed' });
    expect((await status())!.message).toMatch(/^Could not open that playlist: the site no longer/);
  });

  it('shows each song as soon as it is there, and measures it while the next one comes', async () => {
    mac.playlist({ title: 'New', tracks: [track('2'), track('3', { downloadMs: 60_000 })] });
    await start({ url: LINK });
    const songs = async () => (await crates()).find(({ name }) => name === 'New')?.tracks ?? [];
    await vi.waitFor(async () => expect(await songs()).toHaveLength(1), 5000);
    await vi.waitFor(async () => expect((await songs())[0]!.profile).not.toBeNull(), 5000);
    expect(await songs()).toHaveLength(1);
    expect((await status())!.state).toBe('running');
  });

  it('is finished when the songs are there, although they are still being measured', async () => {
    mac.install('ffprobe', 'exec node -e "setTimeout(() => {}, 3000)"');
    mac.playlist({ title: 'New', tracks: [track('2')] });
    await start({ url: LINK });
    await finished();
    const answer: StudioStatus = (await ask('/api/status.json')).json;
    expect(answer).toMatchObject({ sync: { state: 'finished' }, measuring: { total: 1 } });
  });

  it('says what to do when yt-dlp itself breaks', async () => {
    mac.playlist({ title: 'x', tracks: [track('2')], crash: 2 });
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
    [{ url: LINK, crate: '' }, /crate name/],
    [{ crate: 'A' }, /link of a playlist/],
    ['not json', /link of a playlist/],
    [`{"url":"${'x'.repeat(5000)}","crate":"A"}`, /link of a playlist/],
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
