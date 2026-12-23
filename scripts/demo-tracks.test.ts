import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { filterLog, probe } from '../shared/ffmpeg.ts';
import { loudnessFilter, readLoudness } from '../shared/loudness.ts';
import { sourceAtBeat, wholeBars } from '../src/core/grid.ts';
import { demoSet, type DemoTrack } from './demo-set.ts';
import { beatErrors } from './grid-check.ts';

const root = join(import.meta.dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const { tracks }: { tracks: DemoTrack[] } = JSON.parse(read('public/demo-manifest.json'));
const audio = ({ file }: DemoTrack) => join(root, 'public', file);

describe('the demo manifest', () => {
  it('lists the songs of the recipe in order, with no file missing or left over', () => {
    expect(tracks.map(({ id }) => id)).toEqual(demoSet.map(({ id }) => id));
    const files = readdirSync(join(root, 'public/demo-tracks'));
    expect(files.sort()).toEqual(tracks.map(({ id }) => `${id}.webm`).sort());
  });

  it.each(tracks)('gives the core everything it needs about $title', ({ analysis }) => {
    const { grid, key, cues } = analysis;
    expect(analysis.version).toBe(1);
    expect(grid.bpm).toBeGreaterThan(60);
    expect(grid.firstDownbeatS).toBeGreaterThan(0);
    expect(grid.confidence).toBeGreaterThanOrEqual(0.5);
    expect([3, 4]).toContain(grid.beatsPerBar);
    expect(['straight', 'triplet']).toContain(grid.feel);
    expect(key!.camelot).toMatch(/^(1[0-2]|[1-9])[AB]$/);
    expect(sourceAtBeat(grid, 0)).toBe(grid.firstDownbeatS);
    for (const bar of [cues!.mixInBar!, cues!.dropBar!, cues!.mixOutBar!]) {
      expect(Number.isInteger(bar)).toBe(true);
      expect(bar).toBeLessThan(wholeBars(analysis));
    }
  });
});

describe.each(tracks)('$title', (track) => {
  const { analysis } = track;
  const file = audio(track);

  it('was measured as it is now, and has room between its samples', () => {
    const { integratedLufs, peakDb } = readLoudness(filterLog(file, loudnessFilter('sample')));
    expect({ integratedLufs, samplePeakDb: peakDb }).toEqual({
      integratedLufs: analysis.integratedLufs,
      samplePeakDb: analysis.samplePeakDb,
    });
    expect(readLoudness(filterLog(file, loudnessFilter('true'))).peakDb).toBeLessThanOrEqual(-1);
    const { durationS, tags } = probe(file);
    expect(analysis.musicEndS).toBeLessThan(durationS);
    expect(Object.keys(tags)).toEqual(['encoder']);
  });

  it('keeps its beat grid within 10 ms of the music in every half minute', () => {
    for (const { fromS, medianMs } of beatErrors(file, analysis))
      expect(medianMs, `from ${fromS} s`).toBeLessThanOrEqual(10);
  });

  it('is credited: title, artist, composer, licence, source and changes', () => {
    const { title, artist } = track;
    const credit = read('CREDITS.md')
      .split('\n## ')
      .find((section) => section.includes(track.sourceUrl));
    expect(credit?.toLowerCase()).toContain(title.toLowerCase());
    expect(credit).toContain(`by ${artist}`);
    expect(credit).toContain(`](${track.licenseUrl})`);
    expect(credit).toMatch(/^- Composer: \S/m);
    expect(credit).toMatch(/^- Changes: \S/m);
  });

  it('names a licence that allows mixing, and links to that licence', () => {
    const address = {
      'CC0-1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
      'CC-BY-3.0': 'https://creativecommons.org/licenses/by/3.0/',
      'CC-BY-4.0': 'https://creativecommons.org/licenses/by/4.0/',
    }[track.license];
    expect(track.licenseUrl).toBe(address);
  });
});
