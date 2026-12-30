// What the bridge answers a page that reads: the library, a song, the site itself.
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { truncateSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { request } from 'node:http';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANALYSER_VERSION } from '../src/core/analysis.ts';
import type { StudioStatus } from '../src/core/bridge-api.ts';
import { profileOf } from '../src/core/profile.ts';
import type { TrackAnalysis } from '../src/core/track.ts';
import type { Measurer } from './measure.ts';
import { savePlaylistUrl } from './saved-playlist.ts';
import { FakeMac, LINK, renderTone } from './testing/fake-mac.ts';
import { startBridge, type RunningBridge } from './testing/running-bridge.ts';

let mac: FakeMac;
let measurer: Measurer;
let ask: RunningBridge['ask'];
let crates: RunningBridge['crates'];
let firstTrack: RunningBridge['firstTrack'];
let stop: RunningBridge['stop'];
vi.setConfig({ testTimeout: 30_000 });

beforeEach(async () => {
  ({ mac, measurer, ask, crates, firstTrack, stop } = await startBridge());
});
afterEach(() => stop());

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
