import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ANALYSER_VERSION } from '../src/core/analysis.ts';
import { steadyTrack } from '../src/core/fake-tracks.ts';
import { isCurrent, MeasurementCache, readCache, type CachedTrack } from './cache.ts';

let library: string;
beforeEach(() => (library = mkdtempSync(path.join(tmpdir(), 'cache-'))));
afterEach(() => rmSync(library, { recursive: true, force: true }));

const cached: CachedTrack = {
  ...{ version: ANALYSER_VERSION, size: 10, mtimeMs: 5.5 },
  analysis: steadyTrack(120),
};

const inFile = () => path.join(library, 'bpm-cache.json');

it('loses nothing when a sync and the studio write at the same time', async () => {
  const programs = [new MeasurementCache(library), new MeasurementCache(library)];
  const keys = Array.from({ length: 12 }, (_, i) => `House/${i}.webm`);
  await Promise.all(
    keys.map((key, i) => {
      const program = programs[i % 2]!;
      program.add(key, cached);
      return program.save();
    }),
  );
  expect([...(await readCache(library)).keys()].sort()).toEqual(keys.sort());
  expect(readdirSync(library)).toEqual(['bpm-cache.json']);
});

it('sees what the other program measured, without being asked to save anything', async () => {
  const [studio, sync] = [new MeasurementCache(library), new MeasurementCache(library)];
  await studio.refresh();
  sync.add('House/1.webm', cached);
  await sync.save();
  expect(studio.get('House/1.webm')).toBeUndefined();
  await studio.refresh();
  expect(studio.get('House/1.webm')).toEqual(cached);
});

it('writes many results at once, and knows them before that', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const cache = new MeasurementCache(library);
  for (let i = 0; i < 50; i++) cache.add(`House/${i}.webm`, cached);
  expect(cache.get('House/49.webm')).toEqual(cached);
  expect(readdirSync(library)).toEqual([]);
  vi.advanceTimersByTime(5_000);
  vi.useRealTimers();
  await vi.waitFor(async () => expect((await readCache(library)).size).toBe(50));
});

it('keeps what it could not write, and writes it the next time', async () => {
  const cache = new MeasurementCache(library);
  mkdirSync(`${inFile()}.tmp`);
  cache.add('House/1.webm', cached);
  await expect(cache.save()).rejects.toThrow(/EISDIR/);
  expect(cache.get('House/1.webm')).toEqual(cached);
  rmSync(`${inFile()}.tmp`, { recursive: true });
  await cache.save();
  expect((await readCache(library)).size).toBe(1);
});

it('forgets what another version of the analyser found', async () => {
  writeFileSync(inFile(), JSON.stringify({ old: { ...cached, version: 1 }, bad: null }));
  const cache = new MeasurementCache(library);
  cache.add('new', cached);
  await cache.save();
  expect(Object.keys(JSON.parse(readFileSync(inFile(), 'utf8')))).toEqual(['new']);
});

it.each([{ version: 1 }, { size: 11 }, { mtimeMs: 6 }])('measures again after %j', (change) => {
  const { version, size, mtimeMs } = cached;
  expect(isCurrent(cached, { version, size, mtimeMs })).toBe(true);
  expect(isCurrent(cached, { version, size, mtimeMs, ...change })).toBe(false);
  expect(isCurrent(undefined, { version, size, mtimeMs })).toBe(false);
});
