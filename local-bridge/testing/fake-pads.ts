// The folder that the live Remixer's tool leaves in the library. Titles are made up, and so is any sound.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fakePackFile } from '../../src/core/jam/fake-pack.ts';
import type { PackFile } from '../../src/core/jam/loops.ts';

interface PadsOptions {
  /** Another one gives another pack. */
  readonly seed?: number;
  /** Where the tool writes until it is done. */
  readonly folder?: string;
  /** The file to copy for a sound. Without it no file holds any sound. */
  readonly soundOf?: (sound: PackFile['loops' | 'effects'][number]) => string;
}

export function writePads(
  library: string,
  { seed = 1, folder = '.pads', soundOf }: PadsOptions = {},
): PackFile {
  const dir = path.join(library, folder);
  const pack = fakePackFile(seed);
  mkdirSync(dir);
  writeFileSync(path.join(dir, 'pack.json'), JSON.stringify(pack));
  for (const sound of [...pack.loops, ...pack.effects]) {
    const file = path.join(dir, `${sound.id}.webm`);
    if (soundOf) copyFileSync(soundOf(sound), file);
    else writeFileSync(file, `the sound of ${sound.id}`);
  }
  return pack;
}
