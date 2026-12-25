import type { Kits } from '../core/ports.ts';
import { download } from './download.ts';

/** The recordings of our own band. They come with the page, from GitHub Pages and from the Mac alike. */
export class KitSource implements Kits {
  private readonly folder: string;

  /** `pageUrl` is where the page is, with a slash at its end. */
  constructor(pageUrl: string) {
    this.folder = new URL('kits/', pageUrl).href;
  }

  read(file: string): Promise<ArrayBuffer> {
    return download(new URL(file, this.folder).href, (response) => response.arrayBuffer());
  }
}
