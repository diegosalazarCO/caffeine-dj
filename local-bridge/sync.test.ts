// What a sync downloads and how it accounts for it: in this process, against the stand-in for yt-dlp.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { summarise } from './account.ts';
import { FakeMac, track } from './testing/fake-mac.ts';
import { lastAsked, sync, syncAndListen } from './testing/syncing.ts';

const crateFiles = () => readdirSync(path.join(mac.library, 'House')).sort();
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

it('adds what it can, and accounts for every other track', async () => {
  mac.playlist({
    title: 'House',
    tracks: [
      ...[track('1', { title: 'AC/DC' }), track('2', { fate: 'private' })],
      ...[track('3', { fate: 'broken' }), track('4', { fate: 'huge' })],
      ...[track('5', { durationS: 700 }), track('6', { durationS: 700, hideLength: true })],
      ...[track('7', { fate: 'unnamed' }), track('8', { title: '..hidden' })],
      ...[track('9', { fate: 'dropped' }), track('10', { isLive: true })],
    ],
  });
  const { tracks, stopped, unmeasured } = await syncAndListen(mac);
  expect(tracks.map(({ outcome }) => outcome)).toEqual([
    ...['added', 'failed', 'failed', 'failed', 'too long', 'too long', 'failed', 'added'],
    ...['failed', 'failed'],
  ]);
  expect(tracks.map(({ reason }) => reason)).toEqual([
    ...[undefined, 'it is private', expect.stringContaining('brew upgrade yt-dlp')],
    ...['it is larger than 200 MB', '11:40', '11:40', 'it is private', undefined],
    ...['the internet connection failed', 'it is a live stream'],
  ]);
  expect([stopped, unmeasured]).toEqual([null, []]);
  expect(crateFiles()).toEqual([
    ...['.download-archive.txt', '.playlist.json', 'AC⧸DC [1].jpg', 'AC⧸DC [1].webm'],
    ...['hidden [8].jpg', 'hidden [8].webm'],
  ]);
});

it('adds nothing the second time, and does not even start a download', async () => {
  mac.playlist({ title: 'House', tracks: [track('1'), track('2'), track('3')] });
  await sync(mac);
  const before = readFileSync(path.join(mac.library, 'bpm-cache.jsonl'), 'utf8');
  const again = await sync(mac, { crate: 'house' });
  expect(summarise(again.tracks)).toBe('0 added, 3 already there');
  expect(again.crate).toBe('House');
  expect(mac.downloads()).toBe(1);
  expect(readFileSync(path.join(mac.library, 'bpm-cache.jsonl'), 'utf8')).toBe(before);
});

it('tries what failed once more at the end, before it calls it failed', async () => {
  const tracks = [track('1', { fate: 'shaky' }), track('2', { fate: 'private' }), track('3')];
  mac.playlist({ title: 'House', tracks });
  const report = await sync(mac);
  expect(report.tracks.map(({ outcome }) => outcome)).toEqual(['added', 'failed', 'added']);
  expect(lastAsked(mac)).toEqual([1, 2].map((id) => `https://www.youtube.com/watch?v=${id}`));
  expect(mac.downloads()).toBe(2);
  // Another site is asked for the whole list again, and skips what is there.
  const more = [track('4', { fate: 'shaky' }), track('5', { fate: 'unnamed' }), track('6')];
  mac.playlist({ title: 'Night', tracks: more });
  const url = 'https://soundcloud.com/someone/sets/night';
  const night = await sync(mac, { url, crate: 'Night' });
  expect(night.tracks.map(({ outcome }) => outcome)).toEqual(['added', 'failed', 'added']);
  expect(night.tracks[1]!.reason).toBe('it is private');
});

it('asks YouTube for the tracks it listed, and other sites for the whole list', async () => {
  const playlist = { title: 'Mix', entries: [{ id: '2' }, { id: '1' }, { id: '2' }] };
  mac.playlist({ title: 'Mix', tracks: ['1', '2', '3'].map((id) => track(id)) });
  expect(summarise((await sync(mac, { playlist })).tracks)).toBe('2 added, 1 already there');
  expect(lastAsked(mac)).toEqual([2, 1].map((id) => `https://www.youtube.com/watch?v=${id}`));
  const url = 'https://soundcloud.com/someone/sets/night';
  await sync(mac, { url, crate: 'Night' });
  expect(lastAsked(mac)).toEqual([url]);
});

it('says so when yt-dlp itself breaks', async () => {
  mac.playlist({ title: 'House', tracks: [track('1')], crash: 2 });
  const report = await sync(mac);
  expect(report.stopped).toBe('yt-dlp');
  expect(summarise(report.tracks)).toBe('0 added, 1 not reached');
});

it('does not take a yt-dlp that crashed half way for tracks that failed', async () => {
  mac.playlist({ title: 'House', tracks: [track('1'), track('2')] });
  const list = '{"title":"House","entries":[{"id":"1","title":"A"},{"id":"2","title":"B"}]}';
  const crash = `echo 'Traceback (most recent call last):' >&2; echo 'S|{"id":"1","title":"A"}'`;
  // With its spaces, because the name of the folder is random and can hold "-J" too.
  mac.install('yt-dlp', `case "$*" in *" -J "*) echo '${list}' ;; *) ${crash}; exit 1 ;; esac`);
  const report = await sync(mac);
  expect(report.stopped).toBe('yt-dlp');
  expect(summarise(report.tracks)).toBe('0 added, 2 not reached');
});

it('gives a program nothing of the environment but what it needs', async () => {
  vi.stubEnv('SOME_TOKEN', 'secret');
  mac.playlist({ title: 'House', tracks: [track('1')] });
  await sync(mac);
  const runs = mac.ytDlpLog().filter(([event]) => event === 'run');
  expect(runs).toHaveLength(2);
  // The shell that starts the stand-in adds PWD, and on a Mac SHLVL. macOS adds the last one.
  const added = ['PWD', 'SHLVL', '__CF_USER_TEXT_ENCODING'];
  const allowed = ['HOME', 'LANG', 'PATH', 'TMPDIR', ...added];
  for (const [, { env }] of runs)
    expect(env.filter((name: string) => !allowed.includes(name))).toEqual([]);
});
