import { lstat, readdir, statfs } from 'node:fs/promises';
import path from 'node:path';
import { LIMIT_BYTES } from './config.ts';
import { LARGEST_DOWNLOAD_MB } from './yt-dlp.ts';

const FRESH_MS = 10_000;
/** Kept free, because nobody knows how large the next track is before it is there. */
const RESERVE_BYTES = LARGEST_DOWNLOAD_MB * 1024 * 1024;

export interface Room {
  usedBytes: number;
  limitBytes: number;
  /** What can still be added before either the library's limit or the Mac's disk is full. */
  leftBytes: number;
}

/** How much a download may add before it has to stop. */
export const usableBytes = (room: Room): number => Math.max(0, room.leftBytes - RESERVE_BYTES);
export const hasRoom = (room: Room): boolean => usableBytes(room) > 0;

/**
 * Disk space taken by everything in a folder: a hard-linked file once, and a hole as nothing. Not in whole blocks,
 * because this is how the page notices what a sync in the terminal adds, even one line in the cache.
 */
export async function measureUsage(root: string): Promise<number> {
  const linked = new Set<string>();
  const measure = async (file: string): Promise<number> => {
    // Files come and go while a download runs.
    const stat = await lstat(file).catch(() => null);
    if (!stat) return 0;
    if (stat.isFile() && stat.nlink > 1) {
      const id = `${stat.dev}:${stat.ino}`;
      if (linked.has(id)) return 0;
      linked.add(id);
    }
    let bytes = Math.min(stat.size, stat.blocks * 512);
    if (!stat.isDirectory()) return bytes;
    // One at a time: thousands at once would hold up the song the server is sending.
    for (const name of await readdir(file).catch(() => []))
      bytes += await measure(path.join(file, name));
    return bytes;
  };
  return measure(root);
}

export async function measureRoom(library: string, limitBytes = LIMIT_BYTES): Promise<Room> {
  const [usedBytes, disk] = await Promise.all([measureUsage(library), statfs(library)]);
  const leftBytes = Math.max(0, Math.min(limitBytes - usedBytes, disk.bavail * disk.bsize));
  return { usedBytes, limitBytes, leftBytes };
}

/** A library's usage for the status page, which has to answer at once however big the library is. */
export class UsageMeter {
  #root: string;
  #latest: Promise<number>;
  #measuredAt = 0;

  constructor(root: string) {
    this.#root = root;
    this.#latest = this.#measure();
  }

  /** The last count. One older than ten seconds starts a new count for the next caller. */
  read(): Promise<number> {
    const answer = this.#latest;
    if (this.#measuredAt && Date.now() - this.#measuredAt > FRESH_MS) {
      this.#measuredAt = 0;
      void this.#measure().then((bytes) => (this.#latest = Promise.resolve(bytes)));
    }
    return answer;
  }

  async #measure(): Promise<number> {
    const bytes = await measureUsage(this.#root);
    this.#measuredAt = Date.now();
    return bytes;
  }
}
