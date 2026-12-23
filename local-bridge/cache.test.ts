import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { addToCache, isCurrent, readCache, type CachedTrack } from './cache.ts';

let library: string;
beforeEach(() => (library = mkdtempSync(path.join(tmpdir(), 'cache-'))));
afterEach(() => rmSync(library, { recursive: true, force: true }));

const cached: CachedTrack = {
  ...{ version: 1, size: 10, mtimeMs: 5.5 },
  ...{ durationS: 200, integratedLufs: -9, samplePeakDb: -0.1, beat: null },
};

it('loses nothing when a sync and the studio write at the same time', async () => {
  const keys = Array.from({ length: 12 }, (_, i) => `House/${i}.webm`);
  await Promise.all(keys.map((key) => addToCache(library, key, cached)));
  expect([...(await readCache(library)).keys()].sort()).toEqual(keys.sort());
  expect(readdirSync(library)).toEqual(['bpm-cache.json']);
});

it.each([{ version: 2 }, { size: 11 }, { mtimeMs: 6 }])('measures again after %j', (change) => {
  const { version, size, mtimeMs } = cached;
  expect(isCurrent(cached, { version, size, mtimeMs })).toBe(true);
  expect(isCurrent(cached, { version, size, mtimeMs, ...change })).toBe(false);
  expect(isCurrent(undefined, { version, size, mtimeMs })).toBe(false);
});
