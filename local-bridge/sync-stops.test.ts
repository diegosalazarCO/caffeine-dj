// When a sync ends early: a full library, a site that refuses, and the owner who stops it.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { summarise } from './account.ts';
import { hasRoom } from './quota.ts';
import { FakeMac, storedTracks, track } from './testing/fake-mac.ts';
import { sync } from './testing/syncing.ts';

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

it('downloads nothing into a full library', async () => {
  mac.playlist({ title: 'House', tracks: [track('1')] });
  const report = await sync(mac, { limitBytes: 100_000_000 });
  expect(report.stopped).toBe('full');
  expect(summarise(report.tracks)).toBe('0 added, 1 not reached');
  expect(mac.downloads()).toBe(0);
});

it('stops once, between tracks, when the library fills up on the way', async () => {
  const big = path.join(mac.root, 'big.webm');
  writeFileSync(big, Buffer.concat([readFileSync(mac.tone), Buffer.alloc(3_000_000, 1)]));
  // The third one is on its way when the first two have filled the library. It takes less long than the
  // sync lets pass between two looks at the clock, so only the look after each track can stop it in time.
  const tracks = ['1', '2', '3', '4', '5'].map((id) =>
    track(id, { audio: big, downloadMs: id < '3' ? 100 : 5000 }),
  );
  mac.playlist({ title: 'House', tracks });
  const limitBytes = 200 * 1024 * 1024 + 4_000_000;
  const report = await sync(mac, { limitBytes });
  expect(report.stopped).toBe('full');
  expect(report.room.usedBytes).toBeLessThan(limitBytes);
  expect(summarise(report.tracks)).toBe('2 added, 3 not reached');
  expect(mac.ytDlpLog().filter(([event]) => event === 'interrupted')).toHaveLength(1);
});

it('is not cut short when the last track takes the last of the room', async () => {
  mac.playlist({ title: 'House', tracks: [track('1')] });
  await sync(mac);
  const { usedBytes } = (await sync(mac)).room;
  mac.playlist({ title: 'House', tracks: [track('1'), track('2', { downloadMs: 500 })] });
  const report = await sync(mac, { limitBytes: usedBytes + 200 * 1024 * 1024 + 10_000 });
  expect(hasRoom(report.room)).toBe(false);
  expect(summarise(report.tracks)).toBe('1 added, 1 already there');
  expect(report.stopped).toBeNull();
});

it('leaves a site alone that refuses one track after the other', async () => {
  const refused = (id: string) => track(id, { fate: 'refused' });
  const songs = [refused('1'), refused('2'), track('3'), refused('4'), refused('5')];
  mac.playlist({
    title: 'House',
    tracks: [...songs, refused('6'), track('7', { downloadMs: 60_000 })],
  });
  const report = await sync(mac);
  expect(report.stopped).toBe('blocked');
  expect(summarise(report.tracks)).toBe('1 added, 5 failed, 1 not reached');
  expect(mac.ytDlpLog().filter(([event]) => event === 'interrupted')).toHaveLength(1);
});

it('carries on in a playlist of thousands where it was stopped', async () => {
  const tracks = Array.from({ length: 5000 }, (_, i) => track(`${10_000 + i}`));
  const slow = { ...tracks[4993]!, downloadMs: 60_000 };
  mac.playlist({ title: 'House', tracks: tracks.with(4993, slow) });
  const dir = path.join(mac.library, 'House');
  mkdirSync(dir);
  const archived = tracks.slice(0, 4990).map(({ id }) => `youtube ${id}\n`);
  writeFileSync(path.join(dir, '.download-archive.txt'), archived.join(''));
  const stopping = new AbortController();
  const first = await sync(mac, {
    signal: stopping.signal,
    onProgress: ({ done }) => done === 4993 && stopping.abort(),
  });
  expect(first.stopped).toBe('interrupted');
  expect(summarise(first.tracks)).toBe('3 added, 4990 removed by you, 7 not reached');
  mac.playlist({ title: 'House', tracks });
  const rest = await sync(mac);
  expect(rest.stopped).toBeNull();
  expect(summarise(rest.tracks)).toBe('7 added, 3 already there, 4990 removed by you');
  expect(storedTracks(mac.library).size).toBe(10);
});
