// What a sync leaves alone: the songs of other crates, and the ones the owner threw away.
import { rmSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { summarise } from './account.ts';
import { chooseCrate } from './crate.ts';
import { readPlaylistUrl } from './saved-playlist.ts';
import type { SyncJob } from './sync.ts';
import { FakeMac, LINK, track } from './testing/fake-mac.ts';
import { lastAsked, never, sync } from './testing/syncing.ts';
import { listPlaylist } from './yt-dlp.ts';

let mac: FakeMac;
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  mac = new FakeMac();
  vi.stubEnv('PATH', mac.bin);
});
afterEach(() => {
  vi.unstubAllEnvs();
  mac.destroy();
});

it('downloads no track that another crate has', async () => {
  mac.playlist({ title: 'House', tracks: [track('1'), track('2')] });
  await sync(mac);
  mac.playlist({ title: 'Techno', tracks: [track('2'), track('3')] });
  const { tracks } = await sync(mac, { crate: 'Techno' });
  expect(summarise(tracks)).toBe('1 added, 1 in another crate');
  expect(lastAsked(mac)).toEqual(['https://www.youtube.com/watch?v=3']);
  const again = await sync(mac, { crate: 'Techno' });
  expect(summarise(again.tracks)).toBe('0 added, 1 already there, 1 in another crate');
  expect(mac.downloads()).toBe(2);
});

it('brings no track back that the owner removed from another crate', async () => {
  mac.playlist({ title: 'House', tracks: [track('1'), track('2')] });
  await sync(mac);
  rmSync(path.join(mac.library, 'House', 'Song 1 [1].webm'));
  mac.playlist({ title: 'Techno', tracks: [track('1'), track('2'), track('3')] });
  const { tracks } = await sync(mac, { crate: 'Techno' });
  expect(summarise(tracks)).toBe('1 added, 1 in another crate, 1 removed by you');
  expect(lastAsked(mac)).toEqual(['https://www.youtube.com/watch?v=3']);
});

it('does not fetch a track again that the owner deleted, and says so', async () => {
  mac.playlist({ title: 'House', tracks: [track('1'), track('2')] });
  await sync(mac);
  rmSync(path.join(mac.library, 'House', 'Song 1 [1].webm'));
  expect(summarise((await sync(mac)).tracks)).toBe('0 added, 1 already there, 1 removed by you');
});

it('downloads everything again after the whole folder of a crate was deleted', async () => {
  mac.playlist({ title: 'House', tracks: [track('1'), track('2')] });
  await sync(mac);
  rmSync(path.join(mac.library, 'House', 'Song 1 [1].webm'));
  rmSync(path.join(mac.library, 'House'), { recursive: true });
  expect(summarise((await sync(mac, { crate: 'Techno' })).tracks)).toBe('2 added');
});

describe('a deleted track that is asked for by its own link', () => {
  const url = 'https://www.youtube.com/watch?v=1';
  const song = path.join('House', 'Song 1 [1].webm');
  const syncTrack = async (more: Partial<SyncJob> = {}) =>
    sync(mac, { url, playlist: await listPlaylist(url, never), ...more });

  beforeEach(async () => {
    mac.playlist({ title: 'House', tracks: [track('1'), track('2')] });
    await sync(mac);
    rmSync(path.join(mac.library, song));
  });

  it('comes back to its crate, which keeps its playlist, and can be deleted again', async () => {
    expect(summarise((await syncTrack()).tracks)).toBe('1 added');
    expect(lastAsked(mac)).toEqual([url]);
    expect(await readPlaylistUrl(path.join(mac.library, 'House'))).toBe(LINK);
    expect(summarise((await sync(mac)).tracks)).toBe('0 added, 2 already there');
    rmSync(path.join(mac.library, song));
    expect(summarise((await sync(mac)).tracks)).toBe('0 added, 1 already there, 1 removed by you');
  });

  it('comes to another crate too, and stays away from there once it is deleted', async () => {
    const techno = { crate: 'Techno' };
    expect(summarise((await syncTrack(techno)).tracks)).toBe('1 added');
    expect(summarise((await sync(mac)).tracks)).toBe(
      '0 added, 1 already there, 1 in another crate',
    );
    rmSync(path.join(mac.library, 'Techno', 'Song 1 [1].webm'));
    const { tracks } = await sync(mac, techno);
    expect(summarise(tracks)).toBe('0 added, 1 in another crate, 1 removed by you');
  });

  it('stays deleted when a Mix shows nothing but the song it was made from', async () => {
    const mix = 'https://www.youtube.com/watch?v=1&list=RD1';
    mac.playlist({ title: 'Mix', tracks: [track('1'), track('2')], onlyFirst: true });
    const { tracks } = await sync(mac, { url: mix, playlist: await listPlaylist(mix, never) });
    expect(summarise(tracks)).toBe('0 added, 1 removed by you');
  });

  it('stays deleted when it cannot be downloaded any more', async () => {
    const gone = [track('1', { fate: 'private' }), track('2')];
    mac.playlist({ title: 'House', tracks: gone });
    expect(summarise((await syncTrack()).tracks)).toBe('0 added, 1 failed');
    expect(summarise((await sync(mac)).tracks)).toBe('0 added, 1 already there, 1 removed by you');
  });
});

it('does not take the new crate of a single song for the crate of its Mix', async () => {
  const id = 'abcdefghijk';
  const url = `https://www.youtube.com/watch?v=${id}`;
  mac.playlist({ title: 'x', tracks: [track(id, { title: 'The Song' })] });
  await sync(mac, { url, playlist: await listPlaylist(url, never), crate: 'The Song' });
  const mix = `https://www.youtube.com/playlist?list=RD${id}`;
  const chosen = await chooseCrate(mac.library, mix, { title: 'Mix', entries: [{ id }] });
  expect(chosen.name).toBe('Mix');
});

it('brings a deleted track back from a site that is asked by address too', async () => {
  mac.playlist({ title: 'Song 1', tracks: [track('1')] });
  const url = 'https://soundcloud.com/someone/song-1';
  const job = { url, playlist: { title: 'Song 1', entries: [{ id: '1' }], isTrack: true } };
  await sync(mac, job);
  expect(summarise((await sync(mac, job)).tracks)).toBe('0 added, 1 already there');
  rmSync(path.join(mac.library, 'House', 'Song 1 [1].webm'));
  expect(summarise((await sync(mac, job)).tracks)).toBe('1 added');
});
