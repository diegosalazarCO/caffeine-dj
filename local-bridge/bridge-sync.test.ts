// What the bridge does for a page that starts a download, against the stand-in for yt-dlp.
import { realpathSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudioStatus } from '../src/core/bridge-api.ts';
import { acquireLock } from './lock.ts';
import { type FakeMac, LINK, track } from './testing/fake-mac.ts';
import { startBridge, type RunningBridge } from './testing/running-bridge.ts';

let mac: FakeMac;
let ask: RunningBridge['ask'];
let crates: RunningBridge['crates'];
let stop: RunningBridge['stop'];
vi.setConfig({ testTimeout: 30_000 });

beforeEach(async () => {
  ({ mac, ask, crates, stop } = await startBridge());
});
afterEach(() => stop());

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
    // ffprobe says at once that it starts, and then reads no song before this test is through.
    const through = path.join(mac.root, 'through');
    const ffprobe = realpathSync(path.join(mac.bin, 'ffprobe'));
    mac.install(
      'ffprobe',
      `case "$*" in *-version*) ;; *) until [ -e "${through}" ]; do /bin/sleep 0.05; done ;; esac
exec "${ffprobe}" "$@"`,
    );
    mac.playlist({ title: 'New', tracks: [track('2')] });
    try {
      await start({ url: LINK });
      await finished();
      const answer: StudioStatus = (await ask('/api/status.json')).json;
      expect(answer).toMatchObject({ sync: { state: 'finished' }, measuring: { total: 1 } });
    } finally {
      writeFileSync(through, '');
    }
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
