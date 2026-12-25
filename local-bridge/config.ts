import { mkdir, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { Problem } from './problem.ts';

/** About 9,000 songs. */
export const LIMIT_BYTES = 40_000_000_000;

/** The server's port. */
export const PORT = Number(process.env.PORT ?? 8765);

/** Open to the home network, and only while a broadcast runs. */
export const BROADCAST_PORT = PORT + 1;

/**
 * The first of the two ports that are locks; see lock.ts. Never worked out from PORT: a studio moved to
 * another port would no longer see a sync, and both would write the cache. The tests move it.
 */
export const LOCK_PORT = Number(process.env.DJ_LOCK_PORT ?? 8763);

export function libraryPath(): string {
  return path.resolve(process.env.DJ_CRATES || path.join(homedir(), 'DJ-Crates'));
}

/** Creates the library if needed and returns its real path, with links resolved. */
export async function openLibrary(): Promise<string> {
  const root = libraryPath();
  try {
    await mkdir(root, { recursive: true });
    return await realpath(root);
  } catch (cause) {
    throw new Problem(`Cannot open ${root}. Is the disk connected?`, { cause });
  }
}
