import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { Problem } from './problem.ts';
import { readPlaylistUrl } from './saved-playlist.ts';

/** The audio a browser plays, with the type it wants to be told. */
export const AUDIO_TYPES: Partial<Record<string, string>> = {
  '.webm': 'audio/webm',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac', // some free Bandcamp downloads
};

const isHidden = (name: string) => name.startsWith('.'); // .DS_Store, ._Title.webm, .incoming

/** The crates in a library. Symbolic links are left out: they can point anywhere on the Mac. */
export async function listCrates(library: string): Promise<string[]> {
  const found = await readdir(library, { withFileTypes: true }).catch((cause) => {
    // Without the path: the phone shows this too.
    throw new Problem('Cannot open the music folder. Was it moved, or is its disk not connected?', {
      cause,
    });
  });
  return found.filter((entry) => entry.isDirectory() && !isHidden(entry.name)).map((e) => e.name);
}

/** Eleven characters on YouTube, a number on the other sites. Not a year: "Song [1999].mp3". */
const DOWNLOAD = /^(.+) \[([\w-]{11}|(?!(?:19|20)\d\d\])\d+)\]$/;

/** Downloads are called "Title [id].webm". A file from elsewhere has no id. */
export function readName(file: string): { title: string; id?: string } {
  const { name } = path.parse(file);
  const [, title, id] = DOWNLOAD.exec(name) ?? [];
  return title && id ? { title, id } : { title: name };
}

export interface CrateFiles {
  /** By name. */
  tracks: string[];
  /** Names of the pictures beside them. */
  covers: ReadonlySet<string>;
  /** Missing for a crate that no sync has visited since addresses are saved. */
  playlistUrl?: string;
}

export async function listCrateFiles(library: string, crate: string): Promise<CrateFiles> {
  const dir = path.join(library, crate);
  const found = await readdir(dir, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return []; // deleted since the crates were listed
    throw error;
  });
  const names = found.filter((e) => e.isFile() && !isHidden(e.name)).map((e) => e.name);
  const playlistUrl = await readPlaylistUrl(dir);
  return {
    tracks: names.filter((name) => AUDIO_TYPES[path.extname(name).toLowerCase()]).sort(),
    covers: new Set(names.filter((name) => name.endsWith('.jpg'))),
    ...(playlistUrl && { playlistUrl }),
  };
}

export const coverOf = (track: string): string => `${path.parse(track).name}.jpg`;
