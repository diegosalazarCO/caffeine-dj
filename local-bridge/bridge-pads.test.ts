// What the bridge answers a page that asks for the loops of the live Remixer.
import { renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FakeMac } from './testing/fake-mac.ts';
import { writePads } from './testing/fake-pads.ts';
import { startBridge, type RunningBridge } from './testing/running-bridge.ts';

let mac: FakeMac;
let ask: RunningBridge['ask'];
let crates: RunningBridge['crates'];
let firstTrack: RunningBridge['firstTrack'];
let stop: RunningBridge['stop'];
vi.setConfig({ testTimeout: 30_000 });

beforeEach(async () => {
  ({ mac, ask, crates, firstTrack, stop } = await startBridge());
});
afterEach(() => stop());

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
