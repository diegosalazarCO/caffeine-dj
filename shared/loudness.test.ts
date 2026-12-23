import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { filterLog, probe } from './ffmpeg.ts';
import { loudnessFilter, readLoudness } from './loudness.ts';
import { encodeWav } from './wav.ts';

const RATE = 48_000;
const dir = mkdtempSync(join(tmpdir(), 'loudness-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Four seconds of a 1 kHz sine. */
function render(name: string, amplitude: number, channels: number): string {
  const sine = Float32Array.from(
    { length: 4 * RATE },
    (_, i) => amplitude * Math.sin((2 * Math.PI * 1000 * i) / RATE),
  );
  const file = join(dir, `${name}.wav`);
  writeFileSync(file, encodeWav(Array(channels).fill(sine), RATE));
  return file;
}

const measure = (file: string) => readLoudness(filterLog(file, loudnessFilter('sample')));

it('reads a mono file as loud as the same sound in stereo', () => {
  const mono = measure(render('mono', 0.1, 1));
  const stereo = measure(render('stereo', 0.1, 2));
  expect(stereo.integratedLufs).toBeCloseTo(-20, 0);
  expect(mono.integratedLufs).toBeCloseTo(stereo.integratedLufs, 1);
  expect(mono.peakDb).toBeCloseTo(-20, 0);
});

it('reads digital silence as a peak of minus infinity, not as a missing number', () => {
  expect(measure(render('silence', 0, 1))).toEqual({ integratedLufs: -70, peakDb: -Infinity });
});

it('probes the length of a file', () => {
  expect(probe(render('probe', 0.1, 1)).durationS).toBeCloseTo(4, 2);
});
