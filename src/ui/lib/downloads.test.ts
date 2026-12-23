import { describe, expect, it } from 'vitest';
import type { StudioStatus, SyncStatus } from '../../core/bridge-api.ts';
import { describeDownload, Downloads } from './downloads.svelte.ts';

const sync: SyncStatus = {
  ...{ crate: 'Run', state: 'running', done: 3, total: 9, message: 'Paper Boats' },
};
const mac = (change: Partial<SyncStatus> | null, refusal: string | null = null) => ({
  status: { sync: change && { ...sync, ...change } } as StudioStatus,
  refusal,
});

describe('what is said about a download', () => {
  it('has nothing to say when there was none', () => {
    expect(describeDownload(mac(null), false)).toBeNull();
    expect(describeDownload({ status: null, refusal: null }, false)).toBeNull();
  });

  it('opens the playlist until the Mac knows its name', () => {
    expect(describeDownload(mac(null), true)).toEqual({ step: 'opening' });
    expect(describeDownload(mac({ crate: null }), false)).toEqual({ step: 'opening' });
  });

  it('counts the songs while they come', () => {
    expect(describeDownload(mac({}), false)).toEqual({
      ...{ step: 'running', crate: 'Run', done: 3, total: 9, song: 'Paper Boats' },
    });
  });

  it('shows a refusal rather than how the download before it ended', () => {
    const finished = { state: 'finished', message: '9 added' } as const;
    expect(describeDownload(mac(finished), false)).toMatchObject({ words: '9 added' });
    expect(describeDownload(mac(finished, 'No room'), false)).toEqual({
      ...{ step: 'failed', crate: null, words: 'No room' },
    });
  });
});

it('keeps a refused link, so that it can be corrected', async () => {
  const downloads = new Downloads({ download: async () => false });
  downloads.link = 'https://example.org';
  expect(await downloads.ask({ url: downloads.link })).toBe(false);
  expect(downloads.link).toBe('https://example.org');
  expect(downloads.asking).toBe(false);
});
