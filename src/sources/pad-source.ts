import { parsePack, type Pack, type SoundId } from '../core/jam/loops.ts';
import type { LoopSource } from '../core/jam/ports.ts';
import { download, downloadJson } from './download.ts';

/** The loops on the owner's Mac, which also serves this page. */
export class PadSource implements LoopSource {
  private readonly padsUrl: string;

  constructor(siteUrl: string) {
    this.padsUrl = new URL('api/pads', siteUrl).href;
  }

  async pack(): Promise<Pack | null> {
    // As with the crates: the browser asks whether its copy is still good.
    return parsePack(await downloadJson<unknown>(this.padsUrl, { cache: 'no-cache' }));
  }

  /** A file never changes, so the second time the browser takes it from its own copy. */
  read(id: SoundId): Promise<ArrayBuffer> {
    return download(`${this.padsUrl}/${encodeURIComponent(id)}`, (response) =>
      response.arrayBuffer(),
    );
  }
}
