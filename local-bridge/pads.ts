import { lstat } from 'node:fs/promises';
import path from 'node:path';
import { parsePack, type Pack, type SoundId } from '../src/core/jam/loops.ts';
import { isSame } from '../src/core/lib/same.ts';
import { listCrates } from './audio-files.ts';
import { openFile } from './send-file.ts';

interface Reading {
  /** Which file it was. A new pack is written beside the old one and takes its place. */
  stamp: { ino: number; size: number; mtimeMs: number };
  /** What the file says, for the site, which checks it again. */
  json: unknown;
  /** Null when the site could play nothing of it. */
  pack: Pack | null;
}

/**
 * The loops of the live Remixer: `pack.json` and one file for each sound, in a folder of the library that is no crate
 * because its name begins with a dot. A tool outside this repository makes them, and nothing here ever writes there.
 * Older versions are in `.pads` and `.pads-2`, for a studio that still runs an old site.
 */
export class Pads {
  readonly #library: string;
  readonly #dir: string;
  #latest: Reading | null = null;

  constructor(library: string) {
    this.#library = library;
    this.#dir = path.join(library, '.pads-3');
  }

  /** `pack.json` as it is, or null when there is none that the site could play. */
  async pack(): Promise<unknown> {
    const latest = await this.#read();
    return latest?.pack ? latest.json : null;
  }

  /** Where a sound is, or null when the pack has none with this id. Only an id out of the pack becomes a path. */
  async find(id: SoundId): Promise<string | null> {
    const pack = (await this.#read())?.pack;
    return pack?.loops.has(id) || pack?.effects.has(id) ? path.join(this.#dir, `${id}.webm`) : null;
  }

  /** Reads the file again only when it is another one, because a phone asks for hundreds of sounds. */
  async #read(): Promise<Reading | null> {
    // Behind a link the pack would escape the limit of the library.
    const isThere = (await lstat(this.#dir).catch(() => null))?.isDirectory();
    const file = isThere ? await openFile(path.join(this.#dir, 'pack.json')) : null;
    if (!file) {
      // No pack is normal. No music folder is not, and this says so: the phone then tries again.
      await listCrates(this.#library);
      return null;
    }
    try {
      const { ino, size, mtimeMs } = await file.stat();
      const stamp = { ino, size, mtimeMs };
      if (this.#latest && isSame(this.#latest.stamp, stamp)) return this.#latest;
      const json = parseJson(await file.readFile('utf8'));
      const latest = { stamp, json, pack: parsePack(json) };
      this.#latest = latest;
      if (!latest.pack)
        console.error(
          'The loops of the live Remixer cannot be used: their pack.json is damaged, or lists too few. Make them again.',
        );
      return latest;
    } finally {
      await file.close();
    }
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
