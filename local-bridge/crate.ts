import { lstat, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { listCrates } from './audio-files.ts';
import { isMix, isSamePlaylist } from './playlist-url.ts';
import { Problem } from './problem.ts';
import { readArchive, readPlaylistUrl } from './saved-playlist.ts';
import type { Playlist } from './yt-dlp.ts';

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

/** A Mac takes "friday night" and "Friday Night" for the same folder. The cache would not. */
const isSameName = (a: string, b: string): boolean => plain(a) === plain(b);
const plain = (name: string) => name.normalize('NFC').trim().toLowerCase();

/** Where a crate is, or would be. `library` must be a real path. */
export async function findCrate(library: string, rawName: string): Promise<CrateFolder> {
  // Only a new name has to follow the rules: Finder lets the owner call a folder nearly anything.
  const known = (await listCrates(library)).find((name) => isSameName(name, rawName));
  const name = known ?? normalizeCrateName(rawName);
  if (!name)
    throw new Problem(
      'That crate name does not work. Use up to 64 letters, numbers, spaces and simple punctuation, starting with a letter or number.',
    );
  const dir = path.join(library, name);
  if (path.dirname(dir) !== library) throw new Problem('That crate name does not work.');
  return { name, dir };
}

/** Finds a crate, or creates it. */
export async function openCrate(library: string, rawName: string): Promise<CrateFolder> {
  const crate = await findCrate(library, rawName);
  await mkdir(crate.dir).catch((cause: NodeJS.ErrnoException) => {
    if (cause.code !== 'EEXIST')
      throw new Problem('Cannot write to the music folder. Is its disk connected?', { cause });
  });
  if (!(await lstat(crate.dir)).isDirectory())
    throw new Problem(`"${crate.name}" is not a folder. Choose another crate name.`);
  return crate;
}

/**
 * The crate for a playlist nobody has named one for: the one it fills already, or else a crate with its
 * title. Two playlists can share a title, so the second one gets a number.
 */
export async function chooseCrate(
  library: string,
  url: string,
  playlist: Playlist,
): Promise<CrateFolder> {
  const title = suggestCrateName(playlist.title);
  const own: CrateFolder[] = [];
  for (const name of await listCrates(library)) {
    const crate = { name, dir: path.join(library, name) };
    if (await isFilledBy(crate.dir, url, playlist)) own.push(crate);
  }
  const already = own.find(({ name }) => isSameName(name, title)) ?? own[0];
  if (already) return already;

  for (let number = 1; ; number++) {
    const crate = await findCrate(library, number === 1 ? title : `${title} ${number}`);
    const found = await lstat(crate.dir).catch(() => null);
    if (!found || (found.isDirectory() && !(await readPlaylistUrl(crate.dir)))) return crate;
  }
}

/** Crates from before addresses were saved are recognised by what was downloaded into them. */
async function isFilledBy(dir: string, url: string, playlist: Playlist): Promise<boolean> {
  const { entries, isTrack } = playlist;
  const archived = await readArchive(dir);
  // A single track goes back to where it was.
  if (isTrack) return entries.some(({ id }) => archived.has(id));
  const saved = await readPlaylistUrl(dir);
  if (saved) return isSamePlaylist(saved, url);
  // The address of a Mix ends with the song it was made from, which is also the first it shows. The
  // others change each time, and two Mixes can have many in common.
  if (isMix(url)) {
    const [first] = archived;
    return first !== undefined && new URL(url).searchParams.get('list')!.endsWith(first);
  }
  // An ordinary playlist has most of its tracks in common with its crate.
  const shared = entries.filter(({ id }) => archived.has(id)).length;
  return shared > Math.max(entries.length, archived.size) / 2;
}
