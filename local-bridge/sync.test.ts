// The whole sync in this process, against the stand-in for yt-dlp.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { summarise } from './account.ts';
import { chooseCrate } from './crate.ts';
import { Measurer } from './measure.ts';
import { hasRoom } from './quota.ts';
import { readPlaylistUrl } from './saved-playlist.ts';
import { syncPlaylist, type SyncJob } from './sync.ts';
import { FakeMac, renderTone, storedTracks, track } from './testing/fake-mac.ts';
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
    const [key, facts] = [...storedTracks(mac.library)][0]!;
    expect(key).toBe('House/Song 1 [1].webm');
    expect(facts).toMatchObject({ title: 'Real / Title', artist: 'Someone' });
    const { analysis } = facts;
    expect(analysis.musicEndS).toBeCloseTo(4, 1);
    // A 440 Hz sine that peaks at -18 dBFS is -18.8 LUFS in both ears, and 3 less in one.
    expect(analysis.samplePeakDb).toBeCloseTo(-18, 0);
    expect(analysis.integratedLufs).toBeCloseTo(-18.8, 0);
    expect(readdirSync(mac.library)).not.toContain('bpm-cache.jsonl.tmp');
  });

  it('adds nothing the second time, and does not even start a download', async () => {
    mac.playlist({ title: 'House', tracks: [track('1'), track('2'), track('3')] });
    await sync();
    const before = readFileSync(path.join(mac.library, 'bpm-cache.jsonl'), 'utf8');
    const again = await sync({ crate: 'house' });
    expect(summarise(again.tracks)).toBe('0 added, 3 already there');
    expect(again.crate).toBe('House');
    expect(mac.downloads()).toBe(1);
    expect(readFileSync(path.join(mac.library, 'bpm-cache.jsonl'), 'utf8')).toBe(before);
  });

  const asked = () => {
    const { args } = mac.ytDlpLog().findLast(([event]) => event === 'run')![1];
    return args.slice(args.indexOf('--') + 1);
  };

  it('downloads no track that another crate has', async () => {
    mac.playlist({ title: 'House', tracks: [track('1'), track('2')] });
    await sync();
    mac.playlist({ title: 'Techno', tracks: [track('2'), track('3')] });
    const { tracks } = await sync({ crate: 'Techno' });
    expect(summarise(tracks)).toBe('1 added, 1 in another crate');
    expect(asked()).toEqual(['https://www.youtube.com/watch?v=3']);
    const again = await sync({ crate: 'Techno' });
    expect(summarise(again.tracks)).toBe('0 added, 1 already there, 1 in another crate');
    expect(mac.downloads()).toBe(2);
  });

  it('brings no track back that the owner removed from another crate', async () => {
    mac.playlist({ title: 'House', tracks: [track('1'), track('2')] });
    await sync();
    rmSync(path.join(mac.library, 'House', 'Song 1 [1].webm'));
    mac.playlist({ title: 'Techno', tracks: [track('1'), track('2'), track('3')] });
    const { tracks } = await sync({ crate: 'Techno' });
    expect(summarise(tracks)).toBe('1 added, 1 in another crate, 1 removed by you');
    expect(asked()).toEqual(['https://www.youtube.com/watch?v=3']);
  });

  describe('a deleted track that is asked for by its own link', () => {
    const url = 'https://www.youtube.com/watch?v=1';
    const song = path.join('House', 'Song 1 [1].webm');
    const syncTrack = async (more: Partial<SyncJob> = {}) =>
      sync({ url, playlist: await listPlaylist(url, never), ...more });

    beforeEach(async () => {
      mac.playlist({ title: 'House', tracks: [track('1'), track('2')] });
      await sync();
      rmSync(path.join(mac.library, song));
    });

    it('comes back to its crate, which keeps its playlist, and can be deleted again', async () => {
      expect(summarise((await syncTrack()).tracks)).toBe('1 added');
      expect(asked()).toEqual([url]);
      expect(await readPlaylistUrl(path.join(mac.library, 'House'))).toBe(LINK);
      expect(summarise((await sync()).tracks)).toBe('0 added, 2 already there');
      rmSync(path.join(mac.library, song));
      expect(summarise((await sync()).tracks)).toBe('0 added, 1 already there, 1 removed by you');
    });

    it('comes to another crate too, and stays away from there once it is deleted', async () => {
      const techno = { crate: 'Techno' };
      expect(summarise((await syncTrack(techno)).tracks)).toBe('1 added');
      expect(summarise((await sync()).tracks)).toBe('0 added, 1 already there, 1 in another crate');
      rmSync(path.join(mac.library, 'Techno', 'Song 1 [1].webm'));
      const { tracks } = await sync(techno);
      expect(summarise(tracks)).toBe('0 added, 1 in another crate, 1 removed by you');
    });

    it('stays deleted when a Mix shows nothing but the song it was made from', async () => {
      const mix = 'https://www.youtube.com/watch?v=1&list=RD1';
      mac.playlist({ title: 'Mix', tracks: [track('1'), track('2')], onlyFirst: true });
      const { tracks } = await sync({ url: mix, playlist: await listPlaylist(mix, never) });
      expect(summarise(tracks)).toBe('0 added, 1 removed by you');
    });

    it('stays deleted when it cannot be downloaded any more', async () => {
      const gone = [track('1', { fate: 'private' }), track('2')];
      mac.playlist({ title: 'House', tracks: gone });
      expect(summarise((await syncTrack()).tracks)).toBe('0 added, 1 failed');
      expect(summarise((await sync()).tracks)).toBe('0 added, 1 already there, 1 removed by you');
    });
  });

  it('does not take the new crate of a single song for the crate of its Mix', async () => {
    const id = 'abcdefghijk';
    const url = `https://www.youtube.com/watch?v=${id}`;
    mac.playlist({ title: 'x', tracks: [track(id, { title: 'The Song' })] });
    await sync({ url, playlist: await listPlaylist(url, never), crate: 'The Song' });
    const mix = `https://www.youtube.com/playlist?list=RD${id}`;
    const chosen = await chooseCrate(mac.library, mix, { title: 'Mix', entries: [{ id }] });
    expect(chosen.name).toBe('Mix');
  });

  it('brings a deleted track back from a site that is asked by address too', async () => {
    mac.playlist({ title: 'Song 1', tracks: [track('1')] });
    const url = 'https://soundcloud.com/someone/song-1';
    const job = { url, playlist: { title: 'Song 1', entries: [{ id: '1' }], isTrack: true } };
    await sync(job);
    expect(summarise((await sync(job)).tracks)).toBe('0 added, 1 already there');
    rmSync(path.join(mac.library, 'House', 'Song 1 [1].webm'));
    expect(summarise((await sync(job)).tracks)).toBe('1 added');
  });

  it('downloads everything again after the whole folder of a crate was deleted', async () => {
    mac.playlist({ title: 'House', tracks: [track('1'), track('2')] });
    await sync();
    rmSync(path.join(mac.library, 'House', 'Song 1 [1].webm'));
    rmSync(path.join(mac.library, 'House'), { recursive: true });
    expect(summarise((await sync({ crate: 'Techno' })).tracks)).toBe('2 added');
  });

  it('tries what failed once more at the end, before it calls it failed', async () => {
    const tracks = [track('1', { fate: 'shaky' }), track('2', { fate: 'private' }), track('3')];
    mac.playlist({ title: 'House', tracks });
    const report = await sync();
    expect(report.tracks.map(({ outcome }) => outcome)).toEqual(['added', 'failed', 'added']);
    expect(asked()).toEqual([1, 2].map((id) => `https://www.youtube.com/watch?v=${id}`));
    expect(mac.downloads()).toBe(2);
    // Another site is asked for the whole list again, and skips what is there.
    const more = [track('4', { fate: 'shaky' }), track('5', { fate: 'unnamed' }), track('6')];
    mac.playlist({ title: 'Night', tracks: more });
    const url = 'https://soundcloud.com/someone/sets/night';
    const night = await sync({ url, crate: 'Night' });
    expect(night.tracks.map(({ outcome }) => outcome)).toEqual(['added', 'failed', 'added']);
    expect(night.tracks[1]!.reason).toBe('it is private');
  });

  it('asks YouTube for the tracks it listed, and other sites for the whole list', async () => {
    const playlist = { title: 'Mix', entries: [{ id: '2' }, { id: '1' }, { id: '2' }] };
    mac.playlist({ title: 'Mix', tracks: ['1', '2', '3'].map((id) => track(id)) });
    expect(summarise((await sync({ playlist })).tracks)).toBe('2 added, 1 already there');
    expect(asked()).toEqual([2, 1].map((id) => `https://www.youtube.com/watch?v=${id}`));
    const url = 'https://soundcloud.com/someone/sets/night';
    await sync({ url, crate: 'Night' });
    expect(asked()).toEqual([url]);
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

  it('leaves a site alone that refuses one track after the other', async () => {
    const refused = (id: string) => track(id, { fate: 'refused' });
    const songs = [refused('1'), refused('2'), track('3'), refused('4'), refused('5')];
    mac.playlist({
      title: 'House',
      tracks: [...songs, refused('6'), track('7', { downloadMs: 60_000 })],
    });
    const report = await sync();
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
    const first = await sync({
      signal: stopping.signal,
      onProgress: ({ done }) => done === 4993 && stopping.abort(),
    });
    expect(first.stopped).toBe('interrupted');
    expect(summarise(first.tracks)).toBe('3 added, 4990 removed by you, 7 not reached');
    mac.playlist({ title: 'House', tracks });
    const rest = await sync();
    expect(rest.stopped).toBeNull();
    expect(summarise(rest.tracks)).toBe('7 added, 3 already there, 4990 removed by you');
    expect(storedTracks(mac.library).size).toBe(10);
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
    const crash = `echo 'Traceback (most recent call last):' >&2; echo 'S|{"id":"1","title":"A"}'`;
    // With its spaces, because the name of the folder is random and can hold "-J" too.
    mac.install('yt-dlp', `case "$*" in *" -J "*) echo '${list}' ;; *) ${crash}; exit 1 ;; esac`);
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
    // The shell that starts the stand-in adds PWD, and on a Mac SHLVL. macOS adds the last one.
    const added = ['PWD', 'SHLVL', '__CF_USER_TEXT_ENCODING'];
    const allowed = ['HOME', 'LANG', 'PATH', 'TMPDIR', ...added];
    for (const [, { env }] of runs)
      expect(env.filter((name: string) => !allowed.includes(name))).toEqual([]);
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

    expect(await measureUnknown()).toMatchObject([{ file: 'broken.mp3' }]);
    const cache = storedTracks(mac.library);
    expect(Math.round(cache.get('House/Song 1 [1].webm')!.analysis.musicEndS)).toBe(5);
    expect(Math.round(cache.get('House/A\u00f1o.webm')!.analysis.musicEndS)).toBe(2);
    expect(cache.size).toBe(3);
  });

  it('starts again from a damaged cache', async () => {
    mac.playlist({ title: 'House', tracks: [track('1')] });
    await sync();
    writeFileSync(path.join(mac.library, 'bpm-cache.jsonl'), '{"key":"House/Song 1 [1].we');
    await sync();
    expect(storedTracks(mac.library).size).toBe(1);
  });

  it('measures a silent file without writing null', async () => {
    const silent = path.join(mac.root, 'silent.webm');
    mac.playlist({ title: 'House', tracks: [track('1', { audio: silent })] });
    renderTone(silent, 2, {}, 0);
    await sync();
    expect([...storedTracks(mac.library).values()][0]).toMatchObject({
      analysis: { integratedLufs: -70, samplePeakDb: -120 },
    });
  });
});
