import path from 'node:path';
import { listCrateFiles, listCrates, readName } from './audio-files.ts';
import { isYouTube } from './playlist-url.ts';
import { readArchive } from './saved-playlist.ts';
import type { Playlist } from './yt-dlp.ts';

/** The ids of the songs that need no download. */
export interface Owned {
  /** In the playlist's own crate. */
  here: ReadonlySet<string>;
  /** In another crate. The song can be in both. */
  elsewhere: ReadonlySet<string>;
  /**
   * In no crate any more, because the owner threw it away. It must not come back by itself. Empty for
   * the address of a single track: whoever asks for that one wants it back.
   */
  removed: ReadonlySet<string>;
}

/**
 * What the library has already. Other crates only count for YouTube, which is asked for single songs.
 * The other sites are asked for a whole list, where only the crate's own archive can leave one out.
 */
export async function readOwned(
  library: string,
  url: string,
  crate: string,
  { isTrack }: Playlist,
): Promise<Owned> {
  const others = isYouTube(url) ? (await listCrates(library)).filter((name) => name !== crate) : [];
  const [own, ...rest] = await Promise.all([crate, ...others].map((name) => read(library, name)));
  const here = new Set(own!.songs);
  const elsewhere = new Set(rest.flatMap(({ songs }) => songs));
  const archived = isTrack ? [] : [own!, ...rest].flatMap(({ archive }) => [...archive]);
  const removed = new Set(archived.filter((id) => !here.has(id) && !elsewhere.has(id)));
  return { here, elsewhere, removed };
}

async function read(library: string, crate: string) {
  const { tracks } = await listCrateFiles(library, crate);
  const songs = tracks.flatMap((file) => readName(file).id ?? []);
  return { songs, archive: await readArchive(path.join(library, crate)) };
}

export const isOwned = ({ id }: { id: string }, { here, elsewhere, removed }: Owned): boolean =>
  here.has(id) || elsewhere.has(id) || removed.has(id);
