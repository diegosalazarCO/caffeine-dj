import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { chooseCrate, normalizeCrateName, openCrate, suggestCrateName } from './crate.ts';
import { Problem } from './problem.ts';
import { savePlaylistUrl } from './saved-playlist.ts';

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

  it.each(['Metal!', '#1 Rock', 'Guns N’ Roses', '¡Fuerte! 🤘', '90s : 00s', ' Metal '])(
    'finds the folder the owner called %j in Finder',
    async (name) => {
      const dir = path.join(library, name);
      mkdirSync(dir);
      expect(await openCrate(library, name)).toEqual({ name, dir });
      expect(await openCrate(library, name.toUpperCase())).toEqual({ name, dir });
    },
  );

  it('refuses a link to somewhere else, a file, and what is hidden', async () => {
    mkdirSync(path.join(library, '.Trashes'));
    await expect(openCrate(library, '.Trashes')).rejects.toThrow(/does not work/);
    symlinkSync('/etc', path.join(library, 'Linked'));
    writeFileSync(path.join(library, 'File'), '');
    await expect(openCrate(library, 'Linked')).rejects.toThrow(/not a folder/);
    await expect(openCrate(library, 'File')).rejects.toThrow(
      new Problem('"File" is not a folder. Choose another crate name.'),
    );
    await expect(openCrate(library, '../x')).rejects.toThrow(/does not work/);
  });

  it('says so when the music folder is gone or cannot be written, without its path', async () => {
    const gone = path.join(library, 'gone');
    await expect(openCrate(gone, 'New')).rejects.toThrow(
      new Problem('Cannot open the music folder. Was it moved, or is its disk not connected?'),
    );
    // A folder that opens and takes nothing, not even from root.
    const readOnly = process.platform === 'darwin' ? '/System' : '/dev/fd';
    await expect(openCrate(readOnly, 'New')).rejects.toThrow(
      new Problem('Cannot write to the music folder. Is its disk connected?'),
    );
  });
});

describe('chooseCrate', () => {
  const URL = 'https://music.youtube.com/playlist?list=';
  const playlist = { title: 'Fiesta 🔥', entries: ['a', 'b', 'c'].map((id) => ({ id })) };
  const choose = async (list: string) =>
    (await chooseCrate(library, `${URL}${list}`, playlist)).name;
  const crate = async (name: string, list?: string) => {
    const { dir } = await openCrate(library, name);
    if (list) await savePlaylistUrl(dir, `${URL}${list}`);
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

  it('knows the crate of a Mix by its link, although its songs change each time', async () => {
    const ids = (from: number, n: number) =>
      Array.from({ length: n }, (_, i) => `song-${from + i}`);
    const archive = (dir: string, songs: string[]) =>
      writeFileSync(
        path.join(dir, '.download-archive.txt'),
        songs.map((id) => `youtube ${id}\n`).join(''),
      );
    const mix = (title: string, list: string, songs: string[]) => {
      const entries = songs.map((id) => ({ id }));
      return chooseCrate(library, `https://youtube.com/playlist?list=${list}`, { title, entries });
    };
    const seed = 'abcdefghijk';
    archive(await crate('Mix - The Band - The Song'), [seed, ...ids(1, 49)]);
    archive(await crate('Mix - Another Band'), ['another-one', seed, ...ids(1, 48)]);
    // A second look, with 16 songs of the first one, more of them in the other crate.
    const second = [seed, ...ids(35, 49)];
    const title = 'Mix - The Band - The Song';
    expect((await mix(title, `RD${seed}`, second)).name).toBe(title);
    // The owner gave the crate a name of their own.
    renameSync(path.join(library, title), path.join(library, 'Mine'));
    expect((await mix(title, `RD${seed}`, second)).name).toBe('Mine');
    // Once the link is saved, nothing else counts.
    await savePlaylistUrl(
      path.join(library, 'Mine'),
      `https://youtube.com/playlist?list=RD${seed}`,
    );
    expect((await mix('x', `RD${seed}&playnext=1`, ids(900, 50))).name).toBe('Mine');
    // Another Mix of nearly the same songs is a new crate.
    expect((await mix('New', 'RDzyxwvutsrqp', [seed, ...ids(1, 49)])).name).toBe('New');
  });

  it('sends a single track back to the crate it was in, whatever playlist fills that', async () => {
    const back = async (id: string) => {
      const track = { title: 'The Song', entries: [{ id }], isTrack: true };
      return (await chooseCrate(library, `https://youtu.be/${id}`, track)).name;
    };
    await crate('Fiesta', 'PL1');
    writeFileSync(
      path.join(await crate('Saturday', 'PL2'), '.download-archive.txt'),
      'youtube a\nyoutube b\n',
    );
    expect(await back('b')).toBe('Saturday');
    expect(await back('c')).toBe('The Song');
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
