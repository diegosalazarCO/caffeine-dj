import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { ANALYSER_VERSION } from '../src/core/analysis.ts';
import { steadyTrack } from '../src/core/fake-tracks.ts';
import { isCurrent, MeasurementCache, type CachedTrack } from './cache.ts';
import { storedTracks } from './testing/fake-mac.ts';

let library: string;
beforeEach(() => (library = mkdtempSync(path.join(tmpdir(), 'cache-'))));
afterEach(() => rmSync(library, { recursive: true, force: true }));

const cached: CachedTrack = {
  ...{ version: ANALYSER_VERSION, size: 10, mtimeMs: 5.5 },
  analysis: steadyTrack(120),
};
const file = () => path.join(library, 'bpm-cache.jsonl');
const lines = () => readFileSync(file(), 'utf8').split('\n').filter(Boolean);
/** Another program, or this one after a new start. */
async function another(): Promise<MeasurementCache> {
  const cache = new MeasurementCache(library);
  await cache.refresh();
  return cache;
}

it('loses nothing when a sync and the studio write and tidy up at the same time', async () => {
  const programs = [new MeasurementCache(library), new MeasurementCache(library)];
  const keys = Array.from({ length: 40 }, (_, i) => `House/${i}.webm`);
  await Promise.all(
    keys.flatMap((key, i) => {
      const program = programs[i % 2]!;
      // Again and again the same song, so that there is always something to tidy up.
      for (const again of ['House/0.webm', 'House/0.webm', key]) program.add(again, cached);
      return [program.save(), ...(i % 5 ? [] : [program.tidy()])];
    }),
  );
  expect([...storedTracks(library).keys()].sort()).toEqual(keys.sort());
  expect(readdirSync(library)).toEqual(['bpm-cache.jsonl']);
});

it('knows a result at once, and one of the other program after a look at the file', async () => {
  const [studio, sync] = [await another(), await another()];
  sync.add('Años 80/1.webm', cached);
  expect(sync.get('Años 80/1.webm')).toEqual(cached);
  await sync.save();
  expect(studio.get('Años 80/1.webm')).toBeUndefined();
  await studio.refresh();
  expect(studio.get('Años 80/1.webm')).toEqual(cached);
});

it('adds to the file without writing the rest again', async () => {
  const cache = await another();
  cache.add('House/1.webm', cached);
  await cache.save();
  const { ino, size } = statSync(file());
  cache.add('House/2.webm', cached);
  await cache.save();
  expect(statSync(file())).toMatchObject({ ino, size: 2 * size });
});

it.each([1, 20, 200])('loses one result when the program is killed %i bytes into it', async (n) => {
  const before = await another();
  before.add('House/1.webm', cached);
  await before.save();
  appendFileSync(file(), `\n${JSON.stringify({ key: 'House/2.webm', ...cached })}`.slice(0, n));
  const after = await another();
  after.add('House/3.webm', cached);
  await after.save();
  const next = await another();
  const found = ['1', '2', '3'].map((name) => next.get(`House/${name}.webm`));
  expect(found).toEqual([cached, undefined, cached]);
});

it('reads a line only once it is complete', async () => {
  const cache = await another();
  const line = `\n${JSON.stringify({ key: 'House/1.webm', ...cached })}\n`;
  appendFileSync(file(), line.slice(0, 50));
  await cache.refresh();
  appendFileSync(file(), line.slice(50));
  await cache.refresh();
  expect(cache.get('House/1.webm')).toEqual(cached);
});

it('drops what is out of date once it is more than half of the file', async () => {
  const cache = await another();
  cache.add('old', { ...cached, version: 1 });
  cache.add('new', cached);
  await cache.save();
  await (await another()).tidy();
  expect(lines()).toHaveLength(2);
  cache.add('new', { ...cached, size: 11 });
  await cache.save();
  const watching = await another();
  await (await another()).tidy();
  expect(lines()).toHaveLength(1);
  // The other program finds its way in the new file.
  watching.add('newer', cached);
  await watching.save();
  await watching.refresh();
  expect(watching.get('new')).toMatchObject({ size: 11 });
  expect([...storedTracks(library).keys()]).toEqual(['new', 'newer']);
});

it.each([{ version: 1 }, { size: 11 }, { mtimeMs: 6 }])('measures again after %j', (change) => {
  const { version, size, mtimeMs } = cached;
  expect(isCurrent(cached, { version, size, mtimeMs })).toBe(true);
  expect(isCurrent(cached, { version, size, mtimeMs, ...change })).toBe(false);
  expect(isCurrent(undefined, { version, size, mtimeMs })).toBe(false);
});
