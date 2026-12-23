import { readdir } from 'node:fs/promises';
import path from 'node:path';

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
  const found = await readdir(library, { withFileTypes: true });
  return found.filter((entry) => entry.isDirectory() && !isHidden(entry.name)).map((e) => e.name);
}

export interface CrateFiles {
  tracks: string[];
  /** Names of the pictures beside them. */
  covers: ReadonlySet<string>;
}

export async function listCrateFiles(library: string, crate: string): Promise<CrateFiles> {
  const found = await readdir(path.join(library, crate), { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return []; // deleted since the crates were listed
    throw error;
  });
  const names = found.filter((e) => e.isFile() && !isHidden(e.name)).map((e) => e.name);
  return {
    tracks: names.filter((name) => AUDIO_TYPES[path.extname(name).toLowerCase()]).sort(),
    covers: new Set(names.filter((name) => name.endsWith('.jpg'))),
  };
}

/** The site's id of a track, which every download carries at the end of its name. */
const idOf = (track: string) => /\[([^[\]]+)\]\.[^.]+$/.exec(track)?.[1];

/** Ids of the tracks in every crate, or in every crate but one. */
export async function listTrackIds(library: string, except?: string): Promise<Set<string>> {
  const crates = (await listCrates(library)).filter((crate) => crate !== except);
  const files = await Promise.all(crates.map((crate) => listCrateFiles(library, crate)));
  return new Set(files.flatMap(({ tracks }) => tracks.flatMap((track) => idOf(track) ?? [])));
}

export const coverOf = (track: string): string => `${path.parse(track).name}.jpg`;
