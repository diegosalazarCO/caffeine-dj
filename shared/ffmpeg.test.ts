import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, expect, it } from 'vitest';
import {
  decodeChannels,
  decodeMono,
  decodeMonoWithLog,
  ffmpeg,
  filterLog,
  probe,
  startFilm,
} from './ffmpeg.ts';
import { loudnessFilter, readLoudness } from './loudness.ts';
import { decodeWav, encodeWav } from './wav.ts';

const dir = mkdtempSync(path.join(tmpdir(), 'ffmpeg-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const peakOf = (samples: Float32Array) =>
  samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);

it.each([
  ['one channel', '0.35*sin(2*PI*220*t)', 0.35],
  ['two equal channels', '0.35*sin(2*PI*220*t)|0.35*sin(2*PI*220*t)', 0.35],
  ['two different channels', '0.35*sin(2*PI*220*t)|0.15*sin(2*PI*220*t)', 0.25],
  ['one silent channel', '0|0.35*sin(2*PI*220*t)', 0.175],
])('gives the mean of %s, and leaves the loudness alone', (_, sound, peak) => {
  const file = path.join(dir, 'tone.wav');
  const float = ['-c:a', 'pcm_f32le', '-y', file];
  ffmpeg(['-f', 'lavfi', '-i', `aevalsrc=${sound}:s=44100:d=2`, ...float]);
  expect(peakOf(decodeMono(file, 44_100))).toBeCloseTo(peak, 3);
  const { mono, log } = decodeMonoWithLog(file, 22_050, loudnessFilter('sample'));
  expect(peakOf(mono)).toBeCloseTo(peak, 3);
  // Of the loudest channel, which is the same in all four.
  expect(readLoudness(log).peakDb).toBeCloseTo(20 * Math.log10(0.35), 1);
});

it('keeps the channels of a file apart, as they were written', () => {
  const file = path.join(dir, 'sides.wav');
  const sides = [Float32Array.of(0.5, 0, -0.25, 1), Float32Array.of(0.125, -1, 0, 0.75)];
  writeFileSync(file, encodeWav(sides, 48_000));
  expect(decodeChannels(file, 48_000, 2)).toEqual(sides);
  expect(decodeWav(encodeWav(sides, 48_000))).toEqual(sides);
});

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

it('makes a film out of pictures, with the sound of a file under them', async () => {
  const sound = path.join(dir, 'under.wav');
  ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=220:duration=3', '-y', sound]);
  // Twelve small pictures, one after the other in one stream, as a browser would hand them over.
  const pictures = ffmpeg([
    ...['-f', 'lavfi', '-i', 'testsrc=size=64x36:rate=12:duration=1'],
    ...['-f', 'image2pipe', '-c:v', 'png', '-'],
  ]).stdout;
  const out = path.join(dir, 'film.mp4');
  const film = startFilm(out, 12, sound, { from: 1 });
  await film.add(pictures);
  await film.finish();
  // As long as its pictures, which are the shorter of the two.
  expect(probe(out).durationS).toBeCloseTo(1, 1);
  const streams = ffmpeg(['-i', out, '-map', '0:a:0', '-f', 'null', '-']).log;
  expect(streams).toMatch(/Video: h264.*yuv420p.*64x36/);
  expect(streams).toMatch(/Audio: aac/);
});

it('says what ffmpeg said when a film cannot be made', async () => {
  const film = startFilm(path.join(dir, 'none.mp4'), 12, path.join(dir, 'missing.wav'));
  await film.add(Uint8Array.of(1, 2, 3));
  await expect(film.finish()).rejects.toThrow(/missing\.wav/);
});
