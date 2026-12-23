import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyseFile } from './analysis.ts';
import { backgroundAnalyser } from './background.ts';
import { FakeMac, renderTone } from './testing/fake-mac.ts';

const never = new AbortController().signal;
vi.setConfig({ testTimeout: 30_000 });

describe('with real files', () => {
  const analyse = backgroundAnalyser();
  let mac: FakeMac;
  beforeEach(() => (mac = new FakeMac()));
  afterEach(() => mac.destroy());

  it('leaves the server free to send music while it measures a track', async () => {
    const file = path.join(mac.root, 'song.webm');
    renderTone(file, 20);
    let served = 0;
    const serving = setInterval(() => served++, 5);
    const measured = await analyse(file, never);
    clearInterval(serving);
    expect(served).toBeGreaterThan(5);
    expect(measured).toEqual(analyseFile(file));
  });

  it('gives up when it is told to stop, and works for whoever asks next', async () => {
    const file = path.join(mac.root, 'song.webm');
    renderTone(file, 300);
    const stopping = new AbortController();
    const measuring = analyse(file, stopping.signal);
    setTimeout(() => stopping.abort(), 200);
    await expect(measuring).rejects.toThrow();
    await expect(analyse(file, stopping.signal)).rejects.toThrow();
    renderTone(file, 1);
    expect((await analyse(file, never)).analysis.musicEndS).toBeCloseTo(1, 1);
  });
});

describe('its threads', () => {
  const program = './testing/trying-worker.ts';
  const threadOf = async (file: string, analyse: ReturnType<typeof backgroundAnalyser>) =>
    (await analyse(file, never)).title;

  it('serve one song after the other, also after a damaged one', async () => {
    const analyse = backgroundAnalyser({ program });
    const first = await threadOf('a', analyse);
    await expect(threadOf('damaged', analyse)).rejects.toThrow('damaged');
    expect(await threadOf('b', analyse)).toBe(first);
    const both = await Promise.all([threadOf('c', analyse), threadOf('d', analyse)]);
    expect(new Set(both).size).toBe(2);
    expect(both).toContain(first);
  });

  it.each(['exits', 'throws'])('take no other song along when one %s', async (deadly) => {
    const analyse = backgroundAnalyser({ program });
    const slow = analyse('slow', never);
    await expect(analyse(deadly, never)).rejects.toThrow();
    expect((await slow).title).toBeDefined();
    const next = await Promise.all(['a', 'b', 'c'].map((file) => threadOf(file, analyse)));
    expect(new Set(next).size).toBe(3);
  });

  it('end when there is nothing to do, and start again', async () => {
    const analyse = backgroundAnalyser({ program, restMs: 20 });
    const first = await threadOf('a', analyse);
    await sleep(200);
    expect(await threadOf('b', analyse)).not.toBe(first);
  });
});
