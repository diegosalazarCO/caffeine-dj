// What the server reads of the loops, and that nothing else in this folder ever touches them.
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PackFile } from '../src/core/jam/loops.ts';
import { summarise } from './account.ts';
import { listCrates } from './audio-files.ts';
import { chooseCrate, findCrate } from './crate.ts';
import { Measurer } from './measure.ts';
import { Pads } from './pads.ts';
import { Problem } from './problem.ts';
import { hasRoom, measureRoom } from './quota.ts';
import { syncPlaylist, type SyncJob } from './sync.ts';
import { FakeMac, storedTracks, track } from './testing/fake-mac.ts';
import { writePads } from './testing/fake-pads.ts';
import { LARGEST_DOWNLOAD_MB, listPlaylist } from './yt-dlp.ts';

let mac: FakeMac;
let pads: Pads;
let packJson: string;
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  mac = new FakeMac();
  vi.stubEnv('PATH', mac.bin);
  pads = new Pads(mac.library);
  packJson = path.join(mac.library, '.pads-3', 'pack.json');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  mac.destroy();
});

const ofHouse = ({ loops }: PackFile) => loops.filter(({ style }) => style === 'house');

describe('Pads', () => {
  it('has no pack until there is one, and then finds each of its sounds', async () => {
    expect(await pads.pack()).toBeNull();
    const pack = writePads(mac.library);
    expect(await pads.pack()).toEqual(pack);
    const sounds = [...pack.loops, ...pack.effects];
    expect(sounds.length).toBeGreaterThan(300);
    for (const { id } of sounds)
      expect(await pads.find(id)).toBe(path.join(mac.library, '.pads-3', `${id}.webm`));
  });

  it('finds nothing that the pack does not list, not even a file that lies beside it', async () => {
    writePads(mac.library);
    writeFileSync(path.join(mac.library, '.pads-3', 'AAAAAAAAAAAAAAAA.webm'), 'left over');
    for (const id of ['AAAAAAAAAAAAAAAA', 'pack.json', '../bpm-cache', '__proto__', ''])
      expect(await pads.find(id)).toBeNull();
  });

  it('makes no path out of an id that the pack itself got wrong', async () => {
    const { loops, ...rest } = writePads(mac.library);
    const bad = { ...loops[0]!, id: '../../secret.txt' };
    writeFileSync(packJson, JSON.stringify({ ...rest, loops: [...loops, bad] }));
    expect(await pads.find(loops[0]!.id)).not.toBeNull();
    expect(await pads.find(bad.id)).toBeNull();
  });

  it('leaves the first version to a studio that still runs the old site', async () => {
    const errors = vi.spyOn(console, 'error');
    const { id } = writePads(mac.library, { folder: '.pads' }).loops[0]!;
    expect([await pads.pack(), await pads.find(id)]).toEqual([null, null]);
    const second = writePads(mac.library, { seed: 2 });
    expect(await pads.pack()).toEqual(second);
    expect(await pads.find(id)).toBeNull();
    expect(errors).not.toHaveBeenCalled();
  });

  it('takes a pack with a single style', async () => {
    const pack = writePads(mac.library);
    const house = ofHouse(pack);
    writeFileSync(packJson, JSON.stringify({ ...pack, loops: house }));
    expect(await pads.pack()).toEqual({ ...pack, loops: house });
    for (const { id } of house) expect(await pads.find(id)).not.toBeNull();
  });

  it.each<[string, (pack: PackFile) => string]>([
    ['cut off', (pack) => JSON.stringify(pack).slice(0, -1)],
    ['empty', () => ''],
    ['of another kind', () => '[1, 2]'],
    ['of the first version', (pack) => JSON.stringify({ ...pack, version: 1 })],
    ['one loop short', (pack) => JSON.stringify({ ...pack, loops: ofHouse(pack).slice(1) })],
    [
      'for other tempos',
      ({ beatFrames, ...pack }) =>
        JSON.stringify({ ...pack, beatFrames: { ...beatFrames, house: 1 } }),
    ],
  ])('has none when pack.json is %s, and says so once in the terminal', async (_, textOf) => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const pack = writePads(mac.library);
    const { id } = ofHouse(pack).at(-1)!;
    writeFileSync(packJson, textOf(pack));
    expect([await pads.pack(), await pads.find(id), await pads.pack()]).toEqual([null, null, null]);
    expect(errors).toHaveBeenCalledOnce();
    expect(errors.mock.calls[0]![0]).toMatch(/cannot be used.*Make them again\.$/);
  });

  it('keeps the pack as long as size and date are the same, and reads another one at once', async () => {
    const first = writePads(mac.library);
    const { size } = statSync(packJson);
    utimesSync(packJson, 1e9, 1e9);
    expect(await pads.pack()).toEqual(first);
    // The same file with other bytes, which nobody can see from outside. So it was not read again.
    writeFileSync(packJson, ' '.repeat(size));
    utimesSync(packJson, 1e9, 1e9);
    expect(await pads.pack()).toEqual(first);

    // As the tool does it: written beside the old one, and then renamed.
    const second = writePads(mac.library, { seed: 2, folder: '.pads-3-new' });
    expect(await pads.pack()).toEqual(first);
    expect(await pads.find(second.loops[0]!.id)).toBeNull();
    renameSync(path.join(mac.library, '.pads-3'), path.join(mac.library, '.pads-3-old'));
    expect(await pads.pack()).toBeNull();
    renameSync(path.join(mac.library, '.pads-3-new'), path.join(mac.library, '.pads-3'));
    expect(await pads.pack()).toEqual(second);
    expect(await pads.find(second.loops[0]!.id)).not.toBeNull();
    expect(await pads.find(first.loops[0]!.id)).toBeNull();
  });

  it('follows no link, neither to a pack nor to a folder with one', async () => {
    writePads(mac.library, { folder: '.pads-3-new' });
    const elsewhere = path.join(mac.library, '.pads-3-new');
    symlinkSync(elsewhere, path.join(mac.library, '.pads-3'));
    expect(await pads.pack()).toBeNull();
    rmSync(path.join(mac.library, '.pads-3'));
    mkdirSync(path.join(mac.library, '.pads-3'));
    symlinkSync(path.join(elsewhere, 'pack.json'), packJson);
    expect(await pads.pack()).toBeNull();
  });

  it('tells a library without a pack from a music folder that is gone', async () => {
    const { id } = writePads(mac.library).loops[0]!;
    expect(await pads.pack()).not.toBeNull();
    renameSync(mac.library, `${mac.library} away`);
    await expect(pads.pack()).rejects.toThrow(Problem);
    await expect(pads.find(id)).rejects.toThrow('is its disk not connected?');
    renameSync(`${mac.library} away`, mac.library);
    expect(await pads.find(id)).not.toBeNull();
  });
});

describe('the folders of the loops, beside the playlists', () => {
  const never = new AbortController().signal;
  const FOLDERS = ['.pads', '.pads-2', '.pads-3', '.pads-3-new'];
  const LINK = 'https://music.youtube.com/playlist?list=PL1';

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
