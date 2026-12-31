// npm run sync when the owner stops it: Ctrl-C, a closed window, a Mac that shuts down.
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeMac, isRunning, LINK, STACK_TRACE, storedTracks, track } from './testing/fake-mac.ts';

let mac: FakeMac;
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => (mac = new FakeMac()));
afterEach(() => mac.destroy());

describe('npm run sync', () => {
  it('stops cleanly on Ctrl-C, and carries on the next time', async () => {
    const songs = ['1', '3', '4'].map((id) => track(id));
    mac.playlist({ title: 'House', tracks: [...songs, track('2', { downloadMs: 60_000 })] });
    const running = mac.start('sync-playlist.ts', LINK, 'House');
    await running.sees(/3 of 4/);
    await sleep(300);
    running.ctrlC();
    const { code, text } = await running.finished;
    expect(code).toBe(130);
    expect(text).toContain('House: 3 added, 1 not reached');
    expect(text).not.toMatch(STACK_TRACE);

    const interrupted = mac.ytDlpLog().filter(([event]) => event === 'interrupted');
    expect(interrupted).toHaveLength(1);
    expect(isRunning(interrupted[0]![1])).toBe(false);

    mac.playlist({ title: 'House', tracks: [...songs, track('2'), track('5')] });
    const next = await mac.run('sync-playlist.ts', LINK, 'House');
    expect(next).toMatchObject({ code: 0 });
    expect(next.text).toContain('House: 2 added, 3 already there');
    expect(storedTracks(mac.library).size).toBe(5);
  });

  it.each(['SIGHUP', 'SIGTERM'] as const)('stops cleanly on %s too', async (signal) => {
    mac.playlist({ title: 'House', tracks: [track('1'), track('2', { downloadMs: 60_000 })] });
    const running = mac.start('sync-playlist.ts', LINK, 'House');
    await running.sees(/1 of 2/);
    await sleep(300);
    running.kill(signal);
    const { code, text } = await running.finished;
    expect(code).toBe(130);
    expect(text).toContain('House: 1 added, 1 not reached');
    const interrupted = mac.ytDlpLog().filter(([event]) => event === 'interrupted');
    expect(interrupted).toHaveLength(1);
    expect(isRunning(interrupted[0]![1])).toBe(false);
  });
});
