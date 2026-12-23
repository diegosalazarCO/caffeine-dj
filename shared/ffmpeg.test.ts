import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { decodeMono, decodeMonoWithLog, ffmpeg, filterLog } from './ffmpeg.ts';
import { loudnessFilter, readLoudness } from './loudness.ts';

const dir = mkdtempSync(path.join(tmpdir(), 'ffmpeg-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const left = '0.3*sin(2*PI*220*t)*(1+sin(PI*t))';
const right = '0.2*sin(2*PI*330*t)';

it.each(
  ['webm', 'm4a', 'mp3', 'flac'].flatMap((type) =>
    // Opus only knows 48 kHz.
    (type === 'webm' ? [48_000] : [44_100, 48_000]).flatMap((rate) => [
      [type, rate, 'mono', left] as const,
      [type, rate, 'stereo', `${left}|${right}`] as const,
    ]),
  ),
)('decodes and measures %s at %i Hz in %s as two separate runs do', (type, rate, name, sound) => {
  const file = path.join(dir, `${name}-${rate}.${type}`);
  ffmpeg(['-f', 'lavfi', '-i', `aevalsrc=${sound}:s=${rate}:d=3`, '-y', file]);
  const filter = loudnessFilter('sample');
  const { mono, log } = decodeMonoWithLog(file, 22_050, filter);
  expect(mono.length).toBeGreaterThan(65_000);
  expect(Buffer.from(mono.buffer).equals(Buffer.from(decodeMono(file, 22_050).buffer))).toBe(true);
  const loudness = readLoudness(log);
  expect(loudness.integratedLufs).toBeGreaterThan(-40);
  expect(loudness).toEqual(readLoudness(filterLog(file, filter)));
});
