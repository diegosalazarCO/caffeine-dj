import { lstat, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { Problem } from './problem.ts';

const CRATE = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} _\-&'().,+]{0,63}$/u;
const NOT_ALLOWED = /[^\p{L}\p{M}\p{N} _\-&'().,+]+/gu;

export function normalizeCrateName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.normalize('NFC').trim();
  if (!CRATE.test(name) || /[. ]$/.test(name)) return null;
  return Buffer.byteLength(name) <= 200 ? name : null;
}

/** The nearest allowed crate name to a playlist's title, which anyone could have written. */
export function suggestCrateName(title: string): string {
  const name = title
    .normalize('NFC')
    .replace(NOT_ALLOWED, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{N}]+/u, '');
  const short = Array.from(name).slice(0, 48).join(''); // by character, never through one
  return normalizeCrateName(short.replace(/[. ]+$/, '')) ?? 'Playlist';
}

export interface CrateFolder {
  /** The name as the disk spells it. */
  name: string;
  dir: string;
}

/** Where a crate is, or would be. `library` must be a real path. */
export async function findCrate(library: string, rawName: string): Promise<CrateFolder> {
  const wanted = normalizeCrateName(rawName);
  if (!wanted)
    throw new Problem(
      'That crate name does not work. Use up to 64 letters, numbers, spaces and simple punctuation, starting with a letter or number.',
    );
  // A Mac takes "friday night" and "Friday Night" for the same folder. The cache would not.
  const fold = (name: string) => name.normalize('NFC').toLowerCase();
  const name = (await readdir(library)).find((entry) => fold(entry) === fold(wanted)) ?? wanted;
  const dir = path.join(library, name);
  if (path.dirname(dir) !== library) throw new Problem('That crate name does not work.');
  return { name, dir };
}

/** Finds a crate, or creates it. */
export async function openCrate(library: string, rawName: string): Promise<CrateFolder> {
  const crate = await findCrate(library, rawName);
  await mkdir(crate.dir).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'EEXIST') throw error;
  });
  if (!(await lstat(crate.dir)).isDirectory())
    throw new Problem(`"${crate.name}" in ${library} is not a folder. Choose another crate name.`);
  return crate;
}
