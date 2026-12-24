// The loops of a Mac that a test can put to sleep. There is no sound in its files.
import { SourceUnreachable } from '../ports.ts';
import type { Pack, SoundId } from './loops.ts';
import type { LoopSource } from './ports.ts';

export class FakeLoopSource implements LoopSource {
  /** What the Mac has to offer. Null: no loops at all. */
  shelf: Pack | null;
  isAwake = true;
  /** Files that are gone although the pack names them. */
  readonly missing = new Set<SoundId>();
  /** Every file that was asked for, in order. */
  readonly reads: SoundId[] = [];
  /** The most that were ever on their way at once. */
  mostAtOnce = 0;
  /** So large is every file. */
  fileBytes = 4;
  /** While true, files wait for `deliver`. */
  isSlow = false;
  private readonly waiting = new Map<SoundId, () => void>();
  private onTheirWay = 0;

  constructor(shelf: Pack | null) {
    this.shelf = shelf;
  }

  async pack(): Promise<Pack | null> {
    this.expectAwake();
    return this.shelf;
  }

  async read(id: SoundId): Promise<ArrayBuffer> {
    this.reads.push(id);
    this.mostAtOnce = Math.max(this.mostAtOnce, ++this.onTheirWay);
    try {
      if (this.isSlow) await new Promise<void>((arrive) => this.waiting.set(id, arrive));
      else await null;
      this.expectAwake();
      if (this.missing.has(id)) throw new Error('This file is missing');
      return new ArrayBuffer(this.fileBytes);
    } finally {
      this.onTheirWay--;
    }
  }

  /** Lets the files arrive that wait now, or one of them. */
  deliver(id?: SoundId) {
    for (const [each, arrive] of [...this.waiting]) {
      if (id !== undefined && each !== id) continue;
      this.waiting.delete(each);
      arrive();
    }
  }

  private expectAwake() {
    if (!this.isAwake) throw new SourceUnreachable('The Mac sleeps');
  }
}
