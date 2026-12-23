import type { StudioView, StudioWatch } from '../../app/studio.ts';
import type { SyncRequest } from '../../core/bridge-api.ts';

/** By now the Mac has said what became of the request. */
const ANSWER_MS = 3000;

/** What was asked for on this page. It outlives the form, which goes when the music starts. */
export class Downloads {
  /** What is in the field. It stays there when the Mac refuses it. */
  link = $state('');
  /** Asked for, and perhaps not in the Mac's own words yet. */
  asking = $state(false);
  latest = $state.raw<SyncRequest | null>(null);
  private readonly studio: Pick<StudioWatch, 'download'>;

  constructor(studio: Pick<StudioWatch, 'download'>) {
    this.studio = studio;
  }

  /** Resolves to whether the download has begun. */
  async ask(request: SyncRequest): Promise<boolean> {
    if (this.asking) return false;
    this.asking = true;
    this.latest = request;
    try {
      if (!(await this.studio.download(request))) return false;
      if (request.url === this.link) this.link = '';
      await new Promise((resolve) => setTimeout(resolve, ANSWER_MS));
      return true;
    } finally {
      this.asking = false;
    }
  }
}

/** The one download that the Mac works on, or how the last one ended. */
export type Download =
  | { readonly step: 'opening' }
  | {
      readonly step: 'running';
      readonly crate: string;
      readonly done: number;
      readonly total: number;
      readonly song: string;
    }
  | { readonly step: 'finished' | 'failed'; readonly crate: string | null; readonly words: string };

export function describeDownload(
  { status, refusal }: Pick<StudioView, 'status' | 'refusal'>,
  asking: boolean,
): Download | null {
  const sync = status?.sync;
  if (sync?.state === 'running') {
    const { crate, done, total, message } = sync;
    return crate === null
      ? { step: 'opening' }
      : { step: 'running', crate, done, total, song: message };
  }
  if (asking) return { step: 'opening' };
  if (refusal !== null) return { step: 'failed', crate: null, words: refusal };
  return sync ? { step: sync.state, crate: sync.crate, words: sync.message } : null;
}
