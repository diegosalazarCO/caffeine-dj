import { existsSync, lstatSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, expect, it } from 'vitest';
import {
  decodeChannels,
  decodeMono,
  decodeMonoWithLog,
  ffmpeg,
  filterLog,
  filterLogSoon,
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

it('measures without holding the process up as it does while holding it, and says why it failed', async () => {
  const file = path.join(dir, 'soon.wav');
  ffmpeg(['-f', 'lavfi', '-i', 'aevalsrc=0.2*sin(2*PI*330*t):s=48000:d=2', '-y', file]);
  const filter = loudnessFilter('both');
  const [soon, again] = await Promise.all([
    filterLogSoon(file, filter),
    filterLogSoon(file, filter),
  ]);
  expect(readLoudness(soon)).toEqual(readLoudness(filterLog(file, filter)));
  expect(readLoudness(again)).toEqual(readLoudness(soon));
  expect(readLoudness(await filterLogSoon(file, filter, { from: 1 })).integratedLufs).toBeLessThan(
    0,
  );
  await expect(filterLogSoon(path.join(dir, 'missing.wav'), filter)).rejects.toThrow(
    /ffmpeg failed:[^]*missing\.wav/,
  );
});

/** So many small pictures, one after the other in one stream, as a browser would hand them over. */
const picturesFor = (seconds: number) =>
  ffmpeg([
    ...['-f', 'lavfi', '-i', `testsrc=size=64x36:rate=12:duration=${seconds}`],
    ...['-f', 'image2pipe', '-c:v', 'png', '-'],
  ]).stdout;

it('makes a film out of pictures, with the sound of a file under them from where it is asked', async () => {
  // One second of nothing, then a tone.
  const sound = path.join(dir, 'under.wav');
  const late = 'aevalsrc=0.4*sin(2*PI*220*t)*gte(t\\,1):s=48000:d=3';
  ffmpeg(['-f', 'lavfi', '-i', late, '-y', sound]);
  const out = path.join(dir, 'film.mp4');
  const film = startFilm(out, 12, sound, { from: 1 });
  await film.add(picturesFor(1));
  await film.finish();
  // As long as its pictures.
  expect(probe(out).durationS).toBeCloseTo(1, 1);
  const streams = ffmpeg(['-i', out, '-map', '0:a:0', '-f', 'null', '-']).log;
  expect(streams).toMatch(/Video: h264.*yuv420p.*64x36/);
  expect(streams).toMatch(/Audio: aac/);
  // The tone from its first moment on, and not the second of nothing before it.
  expect(peakOf(decodeMono(out, 48_000, { to: 0.5 }))).toBeGreaterThan(0.3);
  expect(existsSync(`${out}.part`)).toBe(false);
});

it('says what ffmpeg said when a film cannot be made, and leaves no file', async () => {
  const out = path.join(dir, 'none.mp4');
  const film = startFilm(out, 12, path.join(dir, 'missing.wav'));
  await film.add(Uint8Array.of(1, 2, 3));
  await expect(film.finish()).rejects.toThrow(/missing\.wav/);
  expect(existsSync(out) || existsSync(`${out}.part`)).toBe(false);
});

it('refuses a film whose sound ends before its pictures', async () => {
  const sound = path.join(dir, 'short.wav');
  ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=220:duration=1', '-y', sound]);
  const out = path.join(dir, 'cut.mp4');
  const film = startFilm(out, 12, sound);
  const pictures = picturesFor(4);
  // One after the other, as a script hands them over, until ffmpeg has had enough.
  const handOver = async () => {
    for (let i = 0; i < 40; i++) await film.add(pictures);
    await film.finish();
  };
  await expect(handOver()).rejects.toThrow(/shorter than the pictures/);
  expect(existsSync(out) || existsSync(`${out}.part`)).toBe(false);
});

it('leaves no film behind when the pictures fail half way', async () => {
  const sound = path.join(dir, 'long.wav');
  ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=220:duration=3', '-y', sound]);
  const out = path.join(dir, 'dropped.mp4');
  const film = startFilm(out, 12, sound);
  await film.add(picturesFor(1));
  film.drop();
  await expect(film.finish()).rejects.toThrow(/given up/);
  expect(existsSync(out) || existsSync(`${out}.part`)).toBe(false);
});

it('refuses a film before its first picture when the sound ends before the asked end', () => {
  const sound = path.join(dir, 'second.wav');
  ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=220:duration=1', '-y', sound]);
  const out = path.join(dir, 'short.mp4');
  // A picture and a half too short, which ffmpeg alone would pass.
  expect(() => startFilm(out, 30, sound, { to: 1.05 })).toThrow(/ends at 1\.00 s, before/);
  expect(existsSync(`${out}.part`)).toBe(false);
});

it('does not write a film through a link that lies where the unfinished one goes', async () => {
  const sound = path.join(dir, 'tone.wav');
  ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=220:duration=2', '-y', sound]);
  const out = path.join(dir, 'linked.mp4');
  const elsewhere = path.join(dir, 'elsewhere.mp4');
  symlinkSync(elsewhere, `${out}.part`);
  const film = startFilm(out, 12, sound, { to: 1 });
  await film.add(picturesFor(1));
  await film.finish();
  expect(existsSync(elsewhere)).toBe(false);
  expect(lstatSync(out).isFile()).toBe(true);
});
