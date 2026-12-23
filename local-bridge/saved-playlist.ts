// What a crate remembers of the playlist that fills it.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { checkPlaylistUrl } from './playlist-url.ts';
import { replaceFile } from './replace-file.ts';
import { archivePath } from './yt-dlp.ts';

const playlistPath = (dir: string) => path.join(dir, '.playlist.json');

export interface SavedPlaylist {
  url: string;
  /** Of every track in the playlist, in its order, whether or not it is in the crate. */
  ids: string[];
}

export async function savePlaylist(dir: string, { url, ids }: SavedPlaylist): Promise<void> {
  await replaceFile(playlistPath(dir), JSON.stringify({ url, ids }));
}

/** Null for a crate no sync has visited since this file exists, and for a file damaged by hand. */
export async function readSavedPlaylist(dir: string): Promise<SavedPlaylist | null> {
  try {
    const { url, ids } = JSON.parse(await readFile(playlistPath(dir), 'utf8'));
    return Array.isArray(ids) ? { url: checkPlaylistUrl(url), ids: ids.map(String) } : null;
  } catch {
    return null;
  }
}

/**
 * Ids of the tracks yt-dlp has finished in a crate. It will not fetch them again, even if the
 * owner has deleted the file since.
 */
export async function readArchive(dir: string): Promise<Set<string>> {
  const text = await readFile(archivePath(dir), 'utf8').catch(() => '');
  return new Set(text.split('\n').flatMap((line) => line.split(' ')[1] ?? []));
}
