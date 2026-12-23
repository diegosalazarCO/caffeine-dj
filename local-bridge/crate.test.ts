import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { chooseCrate, normalizeCrateName, openCrate, suggestCrateName } from './crate.ts';
import { savePlaylist } from './saved-playlist.ts';

const HOSTILE = [
  ...['../../etc', '/etc/passwd', '.ssh', '$(touch x)', '`id`', '-rf', 'a/b', 'a\\b', 'a\nb'],
  ...['x\u001b[31m', 'x\0', ' ', '', '..', 'end.', 'a'.repeat(65), '"; rm -rf ~; "'],
];

describe('normalizeCrateName', () => {
  it.each(['Friday Night', 'Años 80', "Drum & Bass, vol. 2 (90's)", '夜'])('keeps %s', (name) =>
    expect(normalizeCrateName(name)).toBe(name),
  );
  it.each([...HOSTILE, 7, null])('refuses %j', (name) =>
    expect(normalizeCrateName(name)).toBeNull(),
  );
  it('stores accents in one form', () =>
    expect(normalizeCrateName('An\u0303os')).toBe('A\u00f1os'));
});

describe('suggestCrateName', () => {
  it.each([...HOSTILE, '🔥🔥', '夜'.repeat(300)])('turns %j into an allowed name', (title) => {
    const name = suggestCrateName(title);
    expect(normalizeCrateName(name)).toBe(name);
  });
  it('keeps what it can', () => {
    expect(suggestCrateName('Friday Night 🔥 $(rm)')).toBe('Friday Night (rm)');
    expect(suggestCrateName('../../etc')).toBe('etc');
  });
});

let library: string;
beforeEach(() => (library = realpathSync(mkdtempSync(path.join(tmpdir(), 'crate-')))));
afterEach(() => rmSync(library, { recursive: true, force: true }));

describe('openCrate', () => {
  it('creates a folder, and finds it again whatever the capitals or the accents', async () => {
    const first = await openCrate(library, 'Años 80');
    expect(existsSync(first.dir)).toBe(true);
    expect(await openCrate(library, 'AN\u0303OS 80')).toEqual(first);
  });

  it('refuses a link to somewhere else, and a file', async () => {
    mkdirSync(path.join(library, 'real'));
    symlinkSync('/etc', path.join(library, 'Linked'));
    writeFileSync(path.join(library, 'File'), '');
    await expect(openCrate(library, 'Linked')).rejects.toThrow(/not a folder/);
    await expect(openCrate(library, 'File')).rejects.toThrow(/not a folder/);
    await expect(openCrate(library, '../x')).rejects.toThrow(/does not work/);
  });
});

describe('chooseCrate', () => {
  const URL = 'https://music.youtube.com/playlist?list=';
  const playlist = { title: 'Fiesta 🔥', entries: ['a', 'b', 'c'].map((id) => ({ id })) };
  const choose = async (list: string) =>
    (await chooseCrate(library, `${URL}${list}`, playlist)).name;
  const crate = async (name: string, list?: string) => {
    const { dir } = await openCrate(library, name);
    if (list) await savePlaylist(dir, { url: `${URL}${list}`, ids: [] });
    return dir;
  };

  it('names a crate after the playlist, and counts when the name is taken by another', async () => {
    expect(await choose('PL1')).toBe('Fiesta');
    await crate('fiesta', 'PL1');
    expect(await choose('PL2')).toBe('Fiesta 2');
    await crate('Fiesta 2', 'PL2');
    writeFileSync(path.join(library, 'Fiesta 3'), 'not a folder');
    expect(await choose('PL3')).toBe('Fiesta 4');
    expect(await choose('PL1&si=somebody')).toBe('fiesta');
    expect(await choose('PL2')).toBe('Fiesta 2');
  });

  it('takes a crate of that name from before addresses were saved', async () => {
    await crate('Fiesta');
    expect(await choose('PL1')).toBe('Fiesta');
  });

  it('finds the crate the owner gave another name, so that nothing is downloaded twice', async () => {
    await crate('Fiesta', 'PL9');
    await crate('Saturday', 'PL1');
    expect(await choose('PL1')).toBe('Saturday');
    // From before addresses were saved: one with much more in it, and the right one.
    const archive = (dir: string, ids: string) =>
      writeFileSync(
        path.join(dir, '.download-archive.txt'),
        [...ids].map((id) => `youtube ${id}\n`).join(''),
      );
    archive(await crate('Everything'), 'abcdefghij');
    expect(await choose('PL2')).toBe('Fiesta 2');
    const old = await crate('Sunday');
    archive(old, 'acz');
    expect(await choose('PL2')).toBe('Sunday');
  });
});
