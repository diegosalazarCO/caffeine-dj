// Tells whether a file would lie in a git checkout. What holds music of the library is written outside of any.
import { existsSync, realpathSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

/**
 * The checkout that a file lies in or would lie in: the nearest folder above it with a `.git`, or null. It goes by where
 * the file really is, so a link into a checkout, another spelling of its path and a second copy of the repository all count.
 */
export function checkoutOf(file: string): string | null {
  let folder = resolve(file);
  // The file and some folders above it may not be there yet. What is there says where they will be.
  const missing: string[] = [];
  while (!existsSync(folder) && dirname(folder) !== folder) {
    missing.unshift(basename(folder));
    folder = dirname(folder);
  }
  folder = join(realpathSync.native(folder), ...missing);
  for (;;) {
    if (existsSync(join(folder, '.git'))) return folder;
    if (dirname(folder) === folder) return null;
    folder = dirname(folder);
  }
}
