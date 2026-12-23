// The whole sync in this process, against the stand-in for yt-dlp.
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { summarise } from './account.ts';
import { readCache } from './cache.ts';
import { listCrateFiles } from './audio-files.ts';
import { Measurer } from './measure.ts';
import { hasRoom, syncPlaylist, type SyncJob } from './sync.ts';
import { FakeMac, renderTone, track } from './testing/fake-mac.ts';
import { listPlaylist } from './yt-dlp.ts';

const LINK = 'https://music.youtube.com/playlist?list=PL1';
const never = new AbortController().signal;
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

const measureUnknown = () => new Measurer(mac.library, never).measureUnknown();
async function sync(more: Partial<SyncJob> = {}) {
  const measurer = new Measurer(mac.library, never);
  const playlist = await listPlaylist(LINK, never);
  const report = await syncPlaylist({
    ...{ library: mac.library, url: LINK, playlist, crate: 'House', measurer, signal: never },
    ...more,
  });
  return { ...report, unmeasured: await measurer.measureUnknown([report.crate]) };
}
const crateFiles = () => readdirSync(path.join(mac.library, 'House')).sort();

describe('syncPlaylist', () => {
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
    const { tracks, stopped, unmeasured } = await sync();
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

  it('stores loudness and length, and keeps what ffprobe reads in the tags', async () => {
    const tagged = path.join(mac.root, 'tagged.webm');
    renderTone(tagged, 4, { title: 'Real / Title', artist: 'Someone' });
    mac.playlist({ title: 'House', tracks: [track('1', { audio: tagged })] });
    await sync();
    const [key, facts] = [...(await readCache(mac.library))][0]!;
    expect(key).toBe('House/Song 1 [1].webm');
    expect(facts).toMatchObject({ title: 'Real / Title', artist: 'Someone' });
    const { analysis } = facts;
    expect(analysis.musicEndS).toBeCloseTo(4, 1);
    // A 440 Hz sine that peaks at -18 dBFS is -18.8 LUFS in both ears, and 3 less in one.
    expect(analysis.samplePeakDb).toBeCloseTo(-18, 0);
    expect(analysis.integratedLufs).toBeCloseTo(-18.8, 0);
    expect(readdirSync(mac.library)).not.toContain('bpm-cache.json.tmp');
  });

  it('adds nothing the second time, and does not even start a download', async () => {
    mac.playlist({ title: 'House', tracks: [track('1'), track('2'), track('3')] });
    await sync();
    const before = readFileSync(path.join(mac.library, 'bpm-cache.json'), 'utf8');
    const again = await sync({ crate: 'house' });
    expect(summarise(again.tracks)).toBe('0 added, 3 already there');
    expect(again.crate).toBe('House');
    expect(mac.downloads()).toBe(1);
    expect(readFileSync(path.join(mac.library, 'bpm-cache.json'), 'utf8')).toBe(before);
  });

  it('does not fetch a track again that the owner deleted, and says so', async () => {
    mac.playlist({ title: 'House', tracks: [track('1'), track('2')] });
    await sync();
    rmSync(path.join(mac.library, 'House', 'Song 1 [1].webm'));
    expect(summarise((await sync()).tracks)).toBe('0 added, 1 already there, 1 removed by you');
  });

  it('downloads nothing into a full library', async () => {
    mac.playlist({ title: 'House', tracks: [track('1')] });
    const report = await sync({ limitBytes: 100_000_000 });
    expect(report.stopped).toBe('full');
    expect(summarise(report.tracks)).toBe('0 added, 1 not reached');
    expect(mac.downloads()).toBe(0);
  });

  it('stops once, between tracks, when the library fills up on the way', async () => {
    const big = path.join(mac.root, 'big.webm');
    writeFileSync(big, Buffer.concat([readFileSync(mac.tone), Buffer.alloc(3_000_000, 1)]));
    const tracks = ['1', '2', '3', '4', '5'].map((id) => track(id, { audio: big }));
    mac.playlist({ title: 'House', tracks, downloadMs: 1000 });
    const limitBytes = 200 * 1024 * 1024 + 4_000_000;
    const report = await sync({ limitBytes });
    expect(report.stopped).toBe('full');
    expect(report.room.usedBytes).toBeLessThan(limitBytes);
    expect(summarise(report.tracks)).toBe('2 added, 3 not reached');
    expect(mac.ytDlpLog().filter(([event]) => event === 'interrupted')).toHaveLength(1);
  });

  it('is not cut short when the last track takes the last of the room', async () => {
    mac.playlist({ title: 'House', tracks: [track('1')] });
    await sync();
    const { usedBytes } = (await sync()).room;
    mac.playlist({ title: 'House', tracks: [track('1'), track('2', { downloadMs: 500 })] });
    const report = await sync({ limitBytes: usedBytes + 200 * 1024 * 1024 + 10_000 });
    expect(hasRoom(report.room)).toBe(false);
    expect(summarise(report.tracks)).toBe('1 added, 1 already there');
    expect(report.stopped).toBeNull();
  });

  it('says so when yt-dlp itself breaks', async () => {
    mac.playlist({ title: 'House', tracks: [track('1')], crash: 2 });
    const report = await sync();
    expect(report.stopped).toBe('yt-dlp');
    expect(summarise(report.tracks)).toBe('0 added, 1 not reached');
  });

  it('does not take a yt-dlp that crashed half way for tracks that failed', async () => {
    mac.playlist({ title: 'House', tracks: [track('1'), track('2')] });
    const list = '{"title":"House","entries":[{"id":"1","title":"A"},{"id":"2","title":"B"}]}';
    const crash = `echo 'S|{"id":"1","title":"A"}'; echo 'Traceback (most recent call last):' >&2`;
    mac.install('yt-dlp', `case "$*" in *-J*) echo '${list}' ;; *) ${crash}; exit 1 ;; esac`);
    const report = await sync();
    expect(report.stopped).toBe('yt-dlp');
    expect(summarise(report.tracks)).toBe('0 added, 2 not reached');
  });

  it('gives a program nothing of the environment but what it needs', async () => {
    vi.stubEnv('SOME_TOKEN', 'secret');
    mac.playlist({ title: 'House', tracks: [track('1')] });
    await sync();
    const runs = mac.ytDlpLog().filter(([event]) => event === 'run');
    expect(runs).toHaveLength(2);
    // The shell that starts the stand-in adds PWD.
    const allowed = ['HOME', 'LANG', 'PATH', 'PWD', 'TMPDIR'];
    for (const [, { env }] of runs)
      expect(env.filter((name: string) => !allowed.includes(name))).toEqual([]);
  });
});

describe('the order of a crate', () => {
  const titles = async () => {
    const { tracks } = await listCrateFiles(mac.library, 'House');
    return tracks.map((name) => name.replace(/( \[\w+\])?\.webm$/, ''));
  };
  const list = (...names: string[]) =>
    mac.playlist({ title: 'House', tracks: names.map((title) => track(title, { title })) });

  it('is the order of the playlist, also after it changed there', async () => {
    list('Zebra', 'Apple', 'Mango');
    await sync();
    expect(await titles()).toEqual(['Zebra', 'Apple', 'Mango']);
    list('Mango', 'Kiwi', 'Zebra');
    renderTone(path.join(mac.library, 'House', 'By hand.webm'), 1);
    await sync();
    expect(await titles()).toEqual(['Mango', 'Kiwi', 'Zebra', 'Apple', 'By hand']);
  });

  it('comes back with a sync that finds nothing new, for a crate from before', async () => {
    list('Zebra', 'Apple');
    await sync();
    rmSync(path.join(mac.library, 'House', '.playlist.json'));
    expect(await titles()).toEqual(['Apple', 'Zebra']);
    await sync();
    expect(await titles()).toEqual(['Zebra', 'Apple']);
    expect(mac.downloads()).toBe(1);
  });

  it('is right after a sync that was stopped in the middle', async () => {
    const stopping = new AbortController();
    const tracks = ['Zebra', 'Apple', 'Mango'].map((title) => track(title, { title }));
    mac.playlist({ title: 'House', tracks: [...tracks, track('4', { downloadMs: 60_000 })] });
    const report = await sync({
      signal: stopping.signal,
      onProgress: ({ done }) => done === 3 && stopping.abort(),
    });
    expect(report.stopped).toBe('interrupted');
    expect(await titles()).toEqual(['Zebra', 'Apple', 'Mango']);
  });

  it('does without a file that was damaged by hand', async () => {
    list('Zebra', 'Apple');
    await sync();
    writeFileSync(path.join(mac.library, 'House', '.playlist.json'), '{"url":"https://evil.test"');
    expect(await titles()).toEqual(['Apple', 'Zebra']);
  });
});

describe('the repair pass', () => {
  it('measures what is unknown or changed, and only that', async () => {
    mac.playlist({ title: 'House', tracks: [track('1'), track('2')] });
    await sync();
    const file = (name: string) => path.join(mac.library, 'House', name);
    renderTone(file('Song 1 [1].webm'), 5); // replaced
    renderTone(file('An\u0303o.webm'), 2); // copied in by hand, spelled the Mac's way
    writeFileSync(file('._Song 1 [1].webm'), 'a Finder leftover');
    writeFileSync(file('broken.mp3'), 'not audio');

    expect(await measureUnknown()).toEqual(['broken.mp3']);
    const cache = await readCache(mac.library);
    expect(Math.round(cache.get('House/Song 1 [1].webm')!.analysis.musicEndS)).toBe(5);
    expect(Math.round(cache.get('House/A\u00f1o.webm')!.analysis.musicEndS)).toBe(2);
    expect(cache.size).toBe(3);
  });

  it('starts again from a damaged cache', async () => {
    mac.playlist({ title: 'House', tracks: [track('1')] });
    await sync();
    writeFileSync(path.join(mac.library, 'bpm-cache.json'), '{"House/Song 1 [1].we');
    await sync();
    expect((await readCache(mac.library)).size).toBe(1);
  });

  it('measures a silent file without writing null', async () => {
    const silent = path.join(mac.root, 'silent.webm');
    mac.playlist({ title: 'House', tracks: [track('1', { audio: silent })] });
    renderTone(silent, 2, {}, 0);
    await sync();
    expect([...(await readCache(mac.library)).values()][0]).toMatchObject({
      analysis: { integratedLufs: -70, samplePeakDb: -120 },
    });
  });
});
