// The folder that the live Remixer's tool leaves in the library. Titles are made up, and no file holds any sound.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fakePackFile } from '../../src/core/jam/fake-pack.ts';
import type { PackFile } from '../../src/core/jam/loops.ts';

/** Another seed gives another pack. `folder` is where the tool writes until it is done. */
export function writePads(library: string, { seed = 1, folder = '.pads' } = {}): PackFile {
  const dir = path.join(library, folder);
  const pack = fakePackFile(seed);
  mkdirSync(dir);
  writeFileSync(path.join(dir, 'pack.json'), JSON.stringify(pack));
  for (const { id } of [...pack.loops, ...pack.effects])
    writeFileSync(path.join(dir, `${id}.webm`), `the sound of ${id}`);
  return pack;
}
