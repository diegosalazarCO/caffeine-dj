import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { normalizeCrateName, openCrate, suggestCrateName } from './crate.ts';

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

describe('openCrate', () => {
  let library: string;
  beforeEach(() => (library = realpathSync(mkdtempSync(path.join(tmpdir(), 'crate-')))));
  afterEach(() => rmSync(library, { recursive: true, force: true }));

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
