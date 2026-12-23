import { writable } from 'svelte/store';
import type { StudioView } from '../../app/studio.ts';
import type { StudioStatus, SyncRequest } from '../../core/bridge-api.ts';

const QUIET: StudioStatus = {
  mode: 'studio',
  usedBytes: 6.4e9,
  limitBytes: 20e9,
  sync: null,
  measuring: null,
  maySync: true,
};

/** Stands in for the watch on the Mac. A test changes by hand what the Mac says. */
export class FakeStudio {
  readonly asked: SyncRequest[] = [];
  private readonly view = writable<StudioView>({ status: null, offline: false, refusal: null });
  readonly subscribe = this.view.subscribe;
  private refusal: string | null = null;

  constructor(maySync: boolean) {
    this.say({ maySync });
  }

  say(change: Partial<StudioStatus>) {
    this.view.update((view) => ({ ...view, status: { ...QUIET, ...view.status, ...change } }));
  }

  answers(online: boolean) {
    this.view.update((view) => ({ ...view, offline: !online }));
  }

  /** From now on every download is refused, or none. */
  refuse(refusal: string | null) {
    this.refusal = refusal;
  }

  async download(request: SyncRequest): Promise<boolean> {
    this.asked.push(request);
    const { refusal } = this;
    this.view.update((view) => ({ ...view, refusal }));
    return refusal === null;
  }
}
