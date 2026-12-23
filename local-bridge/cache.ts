// bpm-cache.jsonl: what was measured in each file, so that no file is measured twice. One line per result,
// added at the end, because with thousands of beat maps the whole file takes a second to write.
import { createReadStream } from 'node:fs';
import { appendFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { ANALYSER_VERSION } from '../src/core/analysis.ts';
import type { AnalysedFile } from './analysis.ts';
import { CACHE_LOCK, withLock } from './lock.ts';
import { oneAtATime } from './one-at-a-time.ts';
import { replaceFile } from './replace-file.ts';

/** Read at a time. The server can send music in between. */
const PIECE_BYTES = 1 << 20;

/** How to tell that a file, or the analyser, changed since. */
export interface Fingerprint {
  version: number;
  size: number;
  mtimeMs: number;
}

export type CachedTrack = Fingerprint & AnalysedFile;

/** macOS can hand back an accented name in another form than the one that was typed. */
export const cacheKey = (crate: string, file: string): string =>
  `${crate}/${file}`.normalize('NFC');

export async function fingerprint(file: string): Promise<Fingerprint> {
  const { size, mtimeMs } = await stat(file);
  return { version: ANALYSER_VERSION, size, mtimeMs };
}

export const isCurrent = (cached: Fingerprint | undefined, now: Fingerprint): boolean =>
  cached?.version === now.version && cached.size === now.size && cached.mtimeMs === now.mtimeMs;

/** The empty line keeps a line apart from one that was cut off when a program was killed. */
const toLine = (key: string, track: CachedTrack) => `\n${JSON.stringify({ key, ...track })}\n`;

/** The cache as one program sees it. A sync and the studio can both be running, each with its own. */
export class MeasurementCache {
  readonly #file: string;
  readonly #known = new Map<string, CachedTrack>();
  /** How far which file has been read. */
  #read = { file: 0, bytes: 0, lines: 0 };
  #unsaved: string[] = [];

  /** Reads what is new in the file, from whichever program. */
  readonly refresh = oneAtATime(() => this.#readNews());
  /** Writes what is not in the file yet. Throws when that is impossible, and keeps it. */
  readonly save = oneAtATime(() => this.#writeNews());

  constructor(library: string) {
    this.#file = path.join(library, 'bpm-cache.jsonl');
  }

  /** As of the last `refresh`. */
  get(key: string): CachedTrack | undefined {
    return this.#known.get(key);
  }

  /** Known to this program at once, and to others soon. When it cannot be written, `save` says why. */
  add(key: string, track: CachedTrack): void {
    this.#known.set(key, track);
    this.#unsaved.push(toLine(key, track));
    this.save().catch(() => {});
  }

  /** Reads the file, and writes it anew without what is out of date once that is more than half of it. */
  async tidy(): Promise<void> {
    await withLock(CACHE_LOCK, async () => {
      await this.refresh();
      if (this.#read.lines > 2 * this.#known.size) await replaceFile(this.#file, this.#lines());
    });
  }

  *#lines(): Iterable<string> {
    for (const [key, track] of this.#known) yield toLine(key, track);
  }

  async #writeNews(): Promise<void> {
    const lines = [...this.#unsaved];
    if (!lines.length) return;
    // Added while another program tidies up, they would be lost.
    await withLock(CACHE_LOCK, () => appendFile(this.#file, lines.join('')));
    this.#unsaved.splice(0, lines.length);
  }

  async #readNews(): Promise<void> {
    const found = await stat(this.#file).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (!found) return;
    // Another file: somebody has tidied up.
    if (found.ino !== this.#read.file || found.size < this.#read.bytes)
      this.#read = { file: found.ino, bytes: 0, lines: 0 };
    if (found.size === this.#read.bytes) return;
    const range = { start: this.#read.bytes, end: found.size - 1, highWaterMark: PIECE_BYTES };
    let rest: Buffer = Buffer.alloc(0);
    for await (const piece of createReadStream(this.#file, range)) {
      const bytes = Buffer.concat([rest, piece]);
      const whole = bytes.lastIndexOf('\n') + 1;
      for (const line of bytes.toString('utf8', 0, whole).split('\n')) if (line) this.#learn(line);
      this.#read.bytes += whole;
      rest = bytes.subarray(whole);
    }
  }

  #learn(line: string): void {
    this.#read.lines++;
    try {
      const { key, ...track }: CachedTrack & { key: string } = JSON.parse(line);
      // What another version wrote has another shape, and is out of date anyway.
      if (track.version === ANALYSER_VERSION) this.#known.set(key, track);
    } catch {
      // Cut off or damaged. That song is measured again.
    }
  }
}
