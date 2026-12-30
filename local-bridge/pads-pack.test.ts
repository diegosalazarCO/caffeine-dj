// What the server reads of the loops. That nothing else in this folder touches them is in pads.test.ts.
import { mkdirSync, renameSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PackFile } from '../src/core/jam/loops.ts';
import { Pads } from './pads.ts';
import { Problem } from './problem.ts';
import { FakeMac } from './testing/fake-mac.ts';
import { writePads } from './testing/fake-pads.ts';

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
