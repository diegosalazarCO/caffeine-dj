import { mkdir, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

export const LIMIT_BYTES = 20_000_000_000;

/** The server's port. The two ports below it are locks; see lock.ts. */
export const PORT = Number(process.env.PORT ?? 8765);

export function libraryPath(): string {
  return path.resolve(process.env.DJ_CRATES || path.join(homedir(), 'DJ-Crates'));
}

/** Creates the library if needed and returns its real path, with links resolved. */
export async function openLibrary(): Promise<string> {
  const root = libraryPath();
  await mkdir(root, { recursive: true });
  return realpath(root);
}
