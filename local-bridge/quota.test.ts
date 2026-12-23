import {
  appendFileSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  truncateSync,
} from 'node:fs';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { measureRoom, measureUsage, UsageMeter } from './quota.ts';

const MB = 1024 * 1024;
let dir: string;
beforeEach(() => (dir = mkdtempSync(path.join(tmpdir(), 'quota-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const write = (name: string, bytes = MB) =>
  writeFileSync(path.join(dir, name), Buffer.alloc(bytes, 1));

it('counts everything, hidden and unfinished files included', async () => {
  mkdirSync(path.join(dir, 'a/.incoming'), { recursive: true });
  write('a/song.webm');
  write('a/.incoming/half.part');
  const used = await measureUsage(dir);
  expect(used).toBeGreaterThanOrEqual(2 * MB);
  expect(used).toBeLessThan(2.1 * MB);
});

it('counts a linked file once, a hole as nothing, and does not follow symbolic links', async () => {
  write('song.webm');
  linkSync(path.join(dir, 'song.webm'), path.join(dir, 'again.webm'));
  writeFileSync(path.join(dir, 'hole'), '');
  truncateSync(path.join(dir, 'hole'), 50 * MB);
  symlinkSync('/usr', path.join(dir, 'usr'));
  expect(await measureUsage(dir)).toBeLessThan(1.1 * MB);
});

it('notices a single line more', async () => {
  write('song.webm');
  const before = await measureUsage(dir);
  appendFileSync(path.join(dir, 'song.webm'), 'one line');
  expect(await measureUsage(dir)).toBe(before + 8);
});

it('leaves what the limit allows, but never more than the disk has', async () => {
  write('song.webm');
  const near = await measureRoom(dir, 3 * MB);
  expect(near.leftBytes).toBe(3 * MB - near.usedBytes);
  expect((await measureRoom(dir, MB)).leftBytes).toBe(0);
  expect((await measureRoom(dir, Number.MAX_SAFE_INTEGER)).leftBytes).toBeLessThan(2 ** 52);
});

it('answers the status page with the last count, and counts again when that is old', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    const meter = new UsageMeter(dir);
    const first = await meter.read();
    write('song.webm');
    expect(await meter.read()).toBe(first);
    vi.advanceTimersByTime(11_000);
    expect(await meter.read()).toBe(first);
    await vi.waitFor(async () => expect(await meter.read()).toBeGreaterThan(first + MB - 1));
  } finally {
    vi.useRealTimers();
  }
});
