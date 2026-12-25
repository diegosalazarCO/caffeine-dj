// What the audio tests share: a page with the harness in it, and music to play there.
import { readFile, writeFile } from 'node:fs/promises';
import { test as base, expect, type TestInfo } from '@playwright/test';
import { decodeWav, encodeWav } from '../../../shared/wav.ts';
import { steadyTrack } from '../../../src/core/fake-tracks.ts';
import type { TrackAnalysis } from '../../../src/core/track.ts';
import type { BandOptions, BandReport, DeckOptions, RackOptions, Source } from './harness.ts';
import type { SetOptions, SetReport, SetTrack } from './set.ts';
import type { Music } from './tracks.ts';

export { expect };
export const RATE = 48_000;

export interface Lab {
  samplesOf(source: Source): Promise<Float32Array[]>;
  deck(options: DeckOptions): Promise<{ channels: Float32Array[]; heldS: number; loadedS: number }>;
  rack(options: RackOptions): Promise<Float32Array[]>;
  /** Also keeps the sound in the test results, for somebody who can hear. */
  set(name: string, options: SetOptions): Promise<SetReport & Recording>;
  /** Our own band alone. Channels 3 and 4 are what the limiter gets. */
  band(name: string, options: BandOptions): Promise<BandReport & Recording>;
}

interface Recording {
  readonly channels: Float32Array[];
  /** Only the first two of them. */
  readonly file: string;
}

export const test = base.extend<{ lab: Lab }>({
  lab: async ({ page }, use, info) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/caffeine-dj/harness.html');
    await page.waitForFunction(() => 'harness' in globalThis);
    /** Runs something that ends in a download, and reads that. */
    const record = async <T>(name: string, work: Promise<T>): Promise<T & Recording> => {
      const [arrival, result] = await Promise.all([
        page.waitForEvent('download', { timeout: 0 }),
        work,
      ]);
      await arrival.saveAs(info.outputPath(`${name}-all.wav`));
      const channels = decodeWav(await readFile(info.outputPath(`${name}-all.wav`)));
      return { ...result, channels, file: await keep(info, name, channels.slice(0, 2)) };
    };
    await use({
      samplesOf: (source) => page.evaluate((s) => globalThis.harness.samplesOf(s), source),
      deck: (options) => page.evaluate((o) => globalThis.harness.deck(o), options),
      rack: (options) => page.evaluate((o) => globalThis.harness.rack(o), options),
      set: (name, options) =>
        record(
          name,
          page.evaluate(([n, o]) => globalThis.harness.set(n, o), [
            `${name}.wav`,
            options,
          ] as const),
        ),
      band: (name, options) =>
        record(
          name,
          page.evaluate(([n, o]) => globalThis.harness.band(n, o), [
            `${name}.wav`,
            options,
          ] as const),
        ),
    });
    expect(errors).toEqual([]);
  },
});

export async function keep(
  info: TestInfo,
  name: string,
  channels: Float32Array[],
): Promise<string> {
  const path = info.outputPath(`${name}.wav`);
  await writeFile(path, encodeWav(channels, RATE));
  return path;
}

/** Leaves the numbers in the test report. */
export function report(info: TestInfo, numbers: Record<string, unknown>): void {
  const round = (_: string, x: unknown) => (typeof x === 'number' ? Number(x.toPrecision(4)) : x);
  info.annotations.push({ type: 'measured', description: JSON.stringify(numbers, round) });
}

const BASS = [
  [55, 55, 65.4, 49],
  [55, 82.4, 55, 73.4],
  [61.7, 55, 61.7, 73.4],
];

export function track(
  id: string,
  analysis: TrackAnalysis,
  { arrivesAtS, ...music }: Partial<Music> & Pick<SetTrack, 'arrivesAtS'> = {},
): SetTrack & { music: Music } {
  const bassHz = BASS[Math.round(analysis.grid.bpm) % BASS.length]!;
  return {
    ...{ id, title: id, analysis, music: { analysis, bassHz, ...music } },
    ...(arrivesAtS !== undefined && { arrivesAtS }),
  };
}

export const steady = (bpm: number, bars = 56) => steadyTrack(bpm, { bars, firstDownbeatS: 0.1 });
