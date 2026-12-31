// What a sync measures, with the real analyser in its threads.
import { readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Measurer } from './measure.ts';
import { FakeMac, renderTone, storedTracks, track } from './testing/fake-mac.ts';
import { never, syncAndListen } from './testing/syncing.ts';

let mac: FakeMac;
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  mac = new FakeMac();
  vi.stubEnv('PATH', mac.bin);
});
afterEach(() => {
  vi.unstubAllEnvs();
  mac.destroy();
});

const measureUnknown = () => new Measurer(mac.library, never).measureUnknown();

it('stores loudness and length, and keeps what ffprobe reads in the tags', async () => {
  const tagged = path.join(mac.root, 'tagged.webm');
  renderTone(tagged, 4, { title: 'Real / Title', artist: 'Someone' });
  mac.playlist({ title: 'House', tracks: [track('1', { audio: tagged })] });
  await syncAndListen(mac);
  const [key, facts] = [...storedTracks(mac.library)][0]!;
  expect(key).toBe('House/Song 1 [1].webm');
  expect(facts).toMatchObject({ title: 'Real / Title', artist: 'Someone' });
  const { analysis } = facts;
  expect(analysis.musicEndS).toBeCloseTo(4, 1);
  // A 440 Hz sine that peaks at -18 dBFS is -18.8 LUFS in both ears, and 3 less in one.
  expect(analysis.samplePeakDb).toBeCloseTo(-18, 0);
  expect(analysis.integratedLufs).toBeCloseTo(-18.8, 0);
  expect(readdirSync(mac.library)).not.toContain('bpm-cache.jsonl.tmp');
});

describe('the repair pass', () => {
  it('measures what is unknown or changed, and only that', async () => {
    mac.playlist({ title: 'House', tracks: [track('1'), track('2')] });
    await syncAndListen(mac);
    const file = (name: string) => path.join(mac.library, 'House', name);
    renderTone(file('Song 1 [1].webm'), 5); // replaced
    renderTone(file('An\u0303o.webm'), 2); // copied in by hand, spelled the Mac's way
    writeFileSync(file('._Song 1 [1].webm'), 'a Finder leftover');
    writeFileSync(file('broken.mp3'), 'not audio');

    expect(await measureUnknown()).toMatchObject([{ file: 'broken.mp3' }]);
    const cache = storedTracks(mac.library);
    expect(Math.round(cache.get('House/Song 1 [1].webm')!.analysis.musicEndS)).toBe(5);
    expect(Math.round(cache.get('House/A\u00f1o.webm')!.analysis.musicEndS)).toBe(2);
    expect(cache.size).toBe(3);
  });

  it('starts again from a damaged cache', async () => {
    mac.playlist({ title: 'House', tracks: [track('1')] });
    await syncAndListen(mac);
    writeFileSync(path.join(mac.library, 'bpm-cache.jsonl'), '{"key":"House/Song 1 [1].we');
    await syncAndListen(mac);
    expect(storedTracks(mac.library).size).toBe(1);
  });

  it('measures a silent file without writing null', async () => {
    const silent = path.join(mac.root, 'silent.webm');
    mac.playlist({ title: 'House', tracks: [track('1', { audio: silent })] });
    renderTone(silent, 2, {}, 0);
    await syncAndListen(mac);
    expect([...storedTracks(mac.library).values()][0]).toMatchObject({
      analysis: { integratedLufs: -70, samplePeakDb: -120 },
    });
  });
});
