// What a crate remembers of the playlist that fills it.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { checkPlaylistUrl } from './playlist-url.ts';
import { replaceFile } from './replace-file.ts';
import { archivePath } from './yt-dlp.ts';

const playlistPath = (dir: string) => path.join(dir, '.playlist.json');

export async function savePlaylistUrl(dir: string, url: string): Promise<void> {
  await replaceFile(playlistPath(dir), JSON.stringify({ url }));
}

/** Null for a crate no sync has visited since this file exists, and for a file damaged by hand. */
export async function readPlaylistUrl(dir: string): Promise<string | null> {
  try {
    return checkPlaylistUrl(JSON.parse(await readFile(playlistPath(dir), 'utf8')).url);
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
