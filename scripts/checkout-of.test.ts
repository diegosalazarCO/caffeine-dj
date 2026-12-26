import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { checkoutOf } from './checkout-of.ts';

const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'checkout-')));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const repo = join(dir, 'repo');
mkdirSync(join(repo, '.git'), { recursive: true });
mkdirSync(join(repo, 'public'));
// A second copy of a repository has a file there, and no folder.
const copy = join(repo, 'copies', 'second');
mkdirSync(copy, { recursive: true });
writeFileSync(join(copy, '.git'), 'gitdir: elsewhere');
mkdirSync(join(dir, 'films'));
symlinkSync(repo, join(dir, 'films', 'link'));

describe('checkoutOf', () => {
  it.each([
    ['a file in its first folder', join(repo, 'film.mp4'), repo],
    ['one deeper in it', join(repo, 'public', 'film.mp4'), repo],
    ['one in a folder that is not there yet', join(repo, 'new', 'deep', 'film.mp4'), repo],
    ['one whose name begins with two dots', join(repo, '..film.mp4'), repo],
    ['one in a second copy', join(copy, 'film.mp4'), copy],
    ['one behind a link into it', join(dir, 'films', 'link', 'film.mp4'), repo],
    ['one reached by going out and in again', join(dir, 'films', '..', 'repo', 'a.mp4'), repo],
  ])('finds the checkout of %s', (_, file, checkout) => {
    expect(checkoutOf(file)).toBe(checkout);
  });

  it.each([
    ['a file outside', join(dir, 'films', 'film.mp4')],
    ['one in a new folder outside', join(dir, 'films', 'new', 'film.mp4')],
    ['one beside the checkout whose name begins like it', join(dir, 'repo-films', 'film.mp4')],
  ])('finds none for %s', (_, file) => {
    expect(checkoutOf(file)).toBeNull();
  });

  it('finds this repository for a file in it', () => {
    expect(checkoutOf(join(import.meta.dirname, 'film.mp4'))).toBe(join(import.meta.dirname, '..'));
  });
});
