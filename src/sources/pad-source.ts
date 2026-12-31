import { parsePack, type Pack, type SoundId } from '../core/jam/loops.ts';
import type { LoopSource } from '../core/jam/ports.ts';
import { download, downloadJson } from './download.ts';

/** The loops of the live Remixer on whatever serves this page. */
export class PadSource implements LoopSource {
  private readonly packUrl: string;
  private readonly urlOf: (id: SoundId) => string;

  constructor(packUrl: string, urlOf: (id: SoundId) => string) {
    this.packUrl = packUrl;
    this.urlOf = urlOf;
  }

  async pack(): Promise<Pack | null> {
    // As with the crates: the browser asks whether its copy is still good.
    return parsePack(await downloadJson<unknown>(this.packUrl, { cache: 'no-cache' }));
  }

  /** A file never changes, so the second time the browser takes it from its own copy. */
  read(id: SoundId): Promise<ArrayBuffer> {
    return download(this.urlOf(id), (response) => response.arrayBuffer());
  }
}

/** Those on the owner's Mac. */
export function padsOfMac(siteUrl: string): LoopSource {
  const { href } = new URL('api/pads', siteUrl);
  return new PadSource(href, (id) => `${href}/${encodeURIComponent(id)}`);
}

/**
 * Those that come with the public site, as files. Whatever is wrong with the pack, the demo then has none, and the
 * Selector plays: a visitor has no Mac to wake up, and should not wait for a second DJ that they have never heard of.
 */
export function padsOfDemo(siteUrl: string): LoopSource {
  const folder = new URL('demo-pads/', siteUrl);
  const pads = new PadSource(
    new URL('pack.json', folder).href,
    (id) => new URL(`${encodeURIComponent(id)}.webm`, folder).href,
  );
  return {
    pack: () => pads.pack().catch(() => null),
    read: (id) => pads.read(id),
  };
}
