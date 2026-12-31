import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { filterLogSoon, probe } from '../shared/ffmpeg.ts';
import { loudnessFilter, readLoudness, readPeaks } from '../shared/loudness.ts';
import { sourceAtBeat, wholeBars } from '../src/core/grid.ts';
import { demoSet, type DemoTrack } from './demo-set.ts';
import { beatErrors } from './grid-check.ts';
import { LICENSES } from './licenses.ts';

const root = join(import.meta.dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const { tracks }: { tracks: DemoTrack[] } = JSON.parse(read('public/demo-manifest.json'));
/** How far beats may be from the attacks in each half minute, where it is the playing that is loose and not the grid. */
const LOOSE_MS: Record<string, readonly number[]> = {
  // Played by hand.
  '34-ghosts': [15, 15, 15, 15],
  // At first the claps come 19 ms before beats 2 and 4. The kicks on 1 and 3 are within 3 ms.
  'bust-this': [20],
};
const audio = ({ file }: DemoTrack) => join(root, 'public', file);

/** Every song measured once, all of them at the same time: the true peak alone was most of this file's 18 seconds. */
const measured = new Map<string, string>();
beforeAll(async () => {
  const logs = tracks.map((track) => filterLogSoon(audio(track), loudnessFilter('both')));
  for (const [i, log] of (await Promise.all(logs)).entries()) measured.set(tracks[i]!.id, log);
});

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
    const log = measured.get(track.id)!;
    const { samplePeakDb, truePeakDb } = readPeaks(log);
    expect({ integratedLufs: readLoudness(log).integratedLufs, samplePeakDb }).toEqual({
      integratedLufs: analysis.integratedLufs,
      samplePeakDb: analysis.samplePeakDb,
    });
    expect(truePeakDb).toBeLessThanOrEqual(-1);
    const { durationS, tags } = probe(file);
    expect(analysis.musicEndS).toBeLessThan(durationS);
    expect(Object.keys(tags)).toEqual(['encoder']);
  });

  it('keeps its beat grid within 10 ms of the music in every half minute, unless it is loose', () => {
    for (const [i, { fromS, medianMs }] of beatErrors(file, analysis).entries())
      expect(medianMs, `from ${fromS} s`).toBeLessThanOrEqual(LOOSE_MS[track.id]?.[i] ?? 10);
  });

  it('is credited: title, artist, composer, licence, source and changes', () => {
    const { title, artist } = track;
    const credit = read('CREDITS.md')
      .split('\n## ')
      .find((section) => section.startsWith(`${title}\n`));
    expect(credit).toContain(`"${title}`);
    expect(credit).toContain(track.sourceUrl);
    expect(credit).toContain(`by ${artist}`);
    expect(credit).toContain(`](${track.licenseUrl})`);
    expect(credit).toMatch(/^- Composer: \S/m);
    expect(credit).toMatch(/^- Changes: \S/m);
    if (track.license.includes('-SA')) expect(credit).toContain('under the same licence');
  });

  it('links to its licence', () => {
    expect(track.licenseUrl).toBe(LICENSES[track.license]);
  });

  it('comes with what the ears of the Mac heard, because the browser has none', () => {
    const numbers = Object.values(analysis.sound!);
    expect(numbers).toHaveLength(8);
    for (const number of numbers) {
      expect(number).toBeGreaterThanOrEqual(0);
      expect(number).toBeLessThanOrEqual(1);
    }
  });
});

it('has at most three songs by one artist', () => {
  for (const { artist } of tracks)
    expect(tracks.filter((track) => track.artist === artist).length, artist).toBeLessThanOrEqual(3);
});
