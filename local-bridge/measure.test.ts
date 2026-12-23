import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { steadyTrack } from '../src/core/fake-tracks.ts';
import type { AnalysedFile } from './analysis.ts';
import { measureAndReport, Measurer, workersFor } from './measure.ts';
import { storedTracks } from './testing/fake-mac.ts';

let library: string;
let stopping: AbortController;
/** The songs whose measuring began, in order. */
let started: string[];
let running: Map<string, { finish(): void; fail(message?: string): void }>;

beforeEach(() => {
  library = mkdtempSync(path.join(tmpdir(), 'measure-'));
  mkdirSync(path.join(library, 'House'));
  stopping = new AbortController();
  started = [];
  running = new Map();
});
afterEach(() => rmSync(library, { recursive: true, force: true }));

/** Takes until the test says that it is finished. */
function analyse(file: string, signal: AbortSignal): Promise<AnalysedFile> {
  const { name } = path.parse(file);
  started.push(name);
  return new Promise((resolve, reject) => {
    const end = (step: () => void) => () => {
      running.delete(name);
      step();
    };
    signal.addEventListener('abort', () => reject(signal.reason));
    running.set(name, {
      finish: end(() => resolve({ analysis: steadyTrack(120), title: `Real ${name}` })),
      fail: (message = 'damaged') => end(() => reject(new Error(message)))(),
    });
  });
}

const songs = (...names: string[]) =>
  names.forEach((name) => writeFileSync(path.join(library, 'House', `${name}.webm`), name));
const measurerWith = (workers: number) => new Measurer(library, stopping.signal, analyse, workers);
/** Waits until these have begun, and no other. Two that begin together do so in any order. */
const sees = (...names: string[]) =>
  vi.waitFor(() => expect(started.toSorted()).toEqual(names.toSorted()));

it('leaves two cores free, and never takes more than four', () => {
  expect([1, 2, 3, 4, 6, 8, 24].map(workersFor)).toEqual([1, 1, 1, 2, 4, 4, 4]);
});

it('measures a few songs at the same time, and says how far it is', async () => {
  songs('1', '2', '3', '4');
  const measurer = measurerWith(2);
  expect(measurer.progress).toBeNull();
  const pass = measurer.measureUnknown();
  await sees('1', '2');
  expect(measurer.progress).toEqual({ done: 0, total: 4 });
  running.get('2')!.finish();
  await sees('1', '2', '3');
  expect(running.size).toBe(2);
  expect(measurer.progress).toEqual({ done: 1, total: 4 });
  running.get('1')!.finish();
  await sees('1', '2', '3', '4');
  running.get('3')!.finish();
  running.get('4')!.fail();
  expect(await pass).toEqual([{ file: '4.webm', reason: 'damaged' }]);
  expect(measurer.progress).toBeNull();
  expect(storedTracks(library).size).toBe(3);
});

it('starts a song somebody wants to hear at once, and measures it only once', async () => {
  songs('1', '2', '3', '4', '5');
  const measurer = measurerWith(1);
  const pass = measurer.measureUnknown();
  await sees('1');
  const wanted = ['1', '4'].map((name) => measurer.analysisOf('House', `${name}.webm`));
  await sees('1', '4');
  // A second one goes before the rest of the pass.
  wanted.push(measurer.analysisOf('House', '5.webm'));
  await sleep(50); // until it has looked at the file and joined the line
  expect(measurer.progress).toEqual({ done: 0, total: 5 });
  running.get('1')!.finish();
  await sees('1', '4', '5');
  running.get('4')!.finish();
  running.get('5')!.finish();
  expect(await Promise.all(wanted)).toEqual(Array(3).fill(steadyTrack(120)));
  for (const name of ['2', '3']) {
    await vi.waitFor(() => expect([...running.keys()]).toEqual([name]));
    running.get(name)!.finish();
  }
  await pass;
  expect(await measurer.analysisOf('House', '4.webm')).toEqual(steadyTrack(120));
  expect(started).toEqual(['1', '4', '5', '2', '3']);
});

it('tells the listener when a file is damaged, and tries again the next time', async () => {
  songs('1');
  const measurer = measurerWith(1);
  const first = measurer.analysisOf('House', '1.webm');
  await sees('1');
  running.get('1')!.fail();
  await expect(first).rejects.toThrow('damaged');
  const second = measurer.analysisOf('House', '1.webm');
  await sees('1', '1');
  running.get('1')!.finish();
  expect(await second).toEqual(steadyTrack(120));
});

it('measures again what another version of the analyser measured, and touches no song', async () => {
  songs('1', '2');
  const file = path.join(library, 'House', '1.webm');
  const { size, mtimeMs } = statSync(file);
  const old = { version: 1, size, mtimeMs, durationS: 200, integratedLufs: -9, beat: null };
  writeFileSync(path.join(library, 'bpm-cache.json'), JSON.stringify({ 'House/1.webm': old }));
  const line = JSON.stringify({ key: 'House/2.webm', ...old });
  writeFileSync(path.join(library, 'bpm-cache.jsonl'), `\n${line}\n`);
  const measurer = measurerWith(4);
  const pass = measurer.measureUnknown();
  await sees('1', '2');
  for (const { finish } of [...running.values()]) finish();
  await pass;
  expect(storedTracks(library).get('House/1.webm')).toMatchObject({ title: 'Real 1' });
  expect(statSync(file)).toMatchObject({ size, mtimeMs });
  expect(readFileSync(file, 'utf8')).toBe('1');
});

it('skips a song that another program measured while it waited', async () => {
  songs('1', '2');
  const [studio, sync] = [measurerWith(1), measurerWith(1)];
  const pass = studio.measureUnknown();
  await sees('1');
  const other = sync.analysisOf('House', '2.webm');
  await sees('1', '2');
  running.get('2')!.finish();
  await other;
  await sync.cache.save();
  running.get('1')!.finish();
  expect(await pass).toEqual([]);
  expect(started).toEqual(['1', '2']);
});

it('goes on when nothing can be stored, says so in the end, and stores it the next time', async () => {
  songs('1', '2');
  const file = path.join(library, 'bpm-cache.jsonl');
  symlinkSync('/no/such/disk', file);
  const measurer = measurerWith(2);
  const pass = measurer.measureUnknown();
  await sees('1', '2');
  for (const { finish } of [...running.values()]) finish();
  await expect(pass).rejects.toThrow(/ENOENT/);
  expect(await measurer.analysisOf('House', '1.webm')).toEqual(steadyTrack(120));
  rmSync(file);
  expect(await measurer.measureUnknown()).toEqual([]);
  expect(storedTracks(library).size).toBe(2);
  expect(started).toHaveLength(2);
});

it('says how many songs have to be measured, and why one could not be', async () => {
  songs('1', '2');
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const found = vi.fn();
  const pass = measureAndReport(measurerWith(2), undefined, found);
  await sees('1', '2');
  expect(found.mock.calls).toEqual([[2]]);
  running.get('1')!.finish();
  running.get('2')!.fail('ffprobe failed:\nmoov atom not found\n2.webm: Invalid data\n');
  await pass;
  expect(errors.mock.calls).toEqual([['Could not measure 2.webm: 2.webm: Invalid data']]);
  errors.mockRestore();
});

it('stops at once, blames no file, and keeps what was finished', async () => {
  songs('1', '2', '3');
  const measurer = measurerWith(1);
  const pass = measurer.measureUnknown();
  await sees('1');
  running.get('1')!.finish();
  await sees('1', '2');
  stopping.abort();
  expect(await pass).toEqual([]);
  expect(started).toEqual(['1', '2']);
  expect([...storedTracks(library).keys()]).toEqual(['House/1.webm']);
  expect(measurer.progress).toBeNull();
});
