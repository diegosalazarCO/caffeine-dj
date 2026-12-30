// That nothing else in this folder ever touches the loops: no sync, no measuring, no tidying.
import { readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { summarise } from './account.ts';
import { listCrates } from './audio-files.ts';
import { chooseCrate, findCrate } from './crate.ts';
import { Measurer } from './measure.ts';
import { Problem } from './problem.ts';
import { hasRoom, measureRoom } from './quota.ts';
import { syncPlaylist, type SyncJob } from './sync.ts';
import { FakeMac, LINK, storedTracks, track } from './testing/fake-mac.ts';
import { writePads } from './testing/fake-pads.ts';
import { LARGEST_DOWNLOAD_MB, listPlaylist } from './yt-dlp.ts';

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

describe('the folders of the loops, beside the playlists', () => {
  const never = new AbortController().signal;
  const FOLDERS = ['.pads', '.pads-2', '.pads-3', '.pads-3-new'];

  /** Every file of these folders, with what is in it and when it was written. */
  const snapshot = () =>
    FOLDERS.flatMap((folder) =>
      readdirSync(path.join(mac.library, folder)).map((name) => {
        const file = path.join(mac.library, folder, name);
        const { ino, mtimeMs } = statSync(file);
        return [folder, name, ino, mtimeMs, readFileSync(file, 'utf8')];
      }),
    );
  const sync = async (more: Partial<SyncJob> = {}) => {
    const measurer = new Measurer(mac.library, never);
    const playlist = await listPlaylist(LINK, never);
    const { name: crate } = await chooseCrate(mac.library, LINK, playlist);
    const report = await syncPlaylist({
      ...{ library: mac.library, url: LINK, playlist, crate, measurer, signal: never },
      ...more,
    });
    // All crates, as when the studio starts. This also tidies the cache.
    return { ...report, unmeasured: await measurer.measureUnknown() };
  };

  let before: ReturnType<typeof snapshot>;
  beforeEach(() => {
    for (const [i, folder] of FOLDERS.entries()) writePads(mac.library, { seed: i + 1, folder });
    before = snapshot();
    expect(before.length).toBeGreaterThan(900);
  });
  afterEach(() => expect(snapshot()).toEqual(before));

  it('stay as they are through downloads, failures, deletions and the tidying after them', async () => {
    const tracks = [track('1'), track('2', { fate: 'broken' }), track('3')];
    mac.playlist({ title: 'House', tracks });
    const first = await sync();
    expect(summarise(first.tracks)).toBe('2 added, 1 failed');
    expect(first.unmeasured).toEqual([]);
    // Nothing of the loops was measured, or can be heard as a song.
    expect([...storedTracks(mac.library).keys()].sort()).toEqual([
      'House/Song 1 [1].webm',
      'House/Song 3 [3].webm',
    ]);
    expect(await listCrates(mac.library)).toEqual(['House']);

    // Lines of an older analyser make the cache worth tidying.
    const old = JSON.stringify({ key: 'House/x', version: 0 });
    writeFileSync(path.join(mac.library, 'bpm-cache.jsonl'), `${old}\n`.repeat(9), { flag: 'a' });
    rmSync(path.join(mac.library, 'House', 'Song 1 [1].webm'));
    expect(summarise((await sync()).tracks)).toBe(
      '0 added, 1 already there, 1 removed by you, 1 failed',
    );
    expect(readFileSync(path.join(mac.library, 'bpm-cache.jsonl'), 'utf8')).not.toContain(old);
    rmSync(path.join(mac.library, 'House'), { recursive: true });
    expect(summarise((await sync()).tracks)).toBe('2 added, 1 failed');
  });

  it('stay as they are when a download is interrupted, and when it carries on', async () => {
    const slow = track('2', { downloadMs: 60_000 });
    mac.playlist({ title: 'House', tracks: [track('1'), slow] });
    const stopping = new AbortController();
    const { stopped } = await sync({
      signal: stopping.signal,
      onProgress: ({ done }) => done === 1 && stopping.abort(),
    });
    expect(stopped).toBe('interrupted');
    mac.playlist({ title: 'House', tracks: [track('1'), track('2')] });
    expect(summarise((await sync()).tracks)).toBe('1 added, 1 already there');
  });

  it('are never a crate, whatever a playlist is called or somebody asks for', async () => {
    mac.playlist({ title: '.pads-3', tracks: [track('1')] });
    expect(await sync()).toMatchObject({ crate: 'pads-3', stopped: null });
    for (const name of [...FOLDERS, '.PADS-3', './.pads-3', 'House/../.pads-3', ' .pads-3'])
      await expect(findCrate(mac.library, name)).rejects.toThrow(Problem);
    await expect(sync({ crate: '.pads-3' })).rejects.toThrow(Problem);
  });

  it('count for the limit of the library, and never make room for a song', async () => {
    const { usedBytes } = await measureRoom(mac.library);
    // A few bytes too little for one more song. Without any one of the folders there would be enough.
    const limitBytes = usedBytes + LARGEST_DOWNLOAD_MB * 1024 * 1024 - 100;
    const hasRoomNow = async () => hasRoom(await measureRoom(mac.library, limitBytes));
    expect(await hasRoomNow()).toBe(false);
    for (const folder of FOLDERS) {
      const [here, away] = [mac.library, mac.root].map((dir) => path.join(dir, folder));
      renameSync(here!, away!);
      expect(await hasRoomNow()).toBe(true);
      renameSync(away!, here!);
    }

    mac.playlist({ title: 'House', tracks: [track('1')] });
    const { tracks, stopped } = await sync({ limitBytes });
    expect([stopped, summarise(tracks)]).toEqual(['full', '0 added, 1 not reached']);
    expect(mac.downloads()).toBe(0);
  });
});
