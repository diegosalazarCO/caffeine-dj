// The one place that runs ffmpeg and ffprobe. Used by scripts/ and local-bridge/.
import {
  execFile,
  spawn,
  spawnSync,
  type ChildProcessWithoutNullStreams,
} from 'node:child_process';
import { renameSync, rmSync } from 'node:fs';
import { programEnv } from './programs.ts';

export interface Excerpt {
  /** Seconds from the start of the file. */
  from?: number;
  to?: number;
}

/** Arguments that open a file, or part of it. */
export function audioInput(file: string, { from, to }: Excerpt = {}): string[] {
  return [
    ...(from ? ['-ss', String(from)] : []),
    ...(to ? ['-to', String(to)] : []),
    ...['-i', file],
  ];
}

const FIRST_AUDIO = ['-map', '0:a:0'];

function run(program: 'ffmpeg' | 'ffprobe', args: string[]): { stdout: Buffer; log: string } {
  const { error, status, stdout, stderr } = spawnSync(program, ['-hide_banner', ...args], {
    maxBuffer: 2 ** 30,
    env: programEnv(),
  });
  if (error) throw new Error(`Could not start ${program}: ${error.message}`);
  const log = stderr.toString();
  if (status !== 0) throw new Error(`${program} failed:\n${log}`);
  return { stdout, log };
}

const QUIET = ['-nostdin', '-nostats'];

export function ffmpeg(args: string[]): { stdout: Buffer; log: string } {
  return run('ffmpeg', [...QUIET, ...args]);
}

/**
 * Turns a recording that is still being made into an MP3, which a device can join at any moment. It takes
 * whatever a browser records, WebM or MP4, on its standard input.
 */
export function startLiveMp3(): ChildProcessWithoutNullStreams {
  const soon = ['-fflags', 'nobuffer', '-probesize', '32768', '-analyzeduration', '0'];
  const mp3 = ['-c:a', 'libmp3lame', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-f', 'mp3'];
  const bare = ['-write_xing', '0', '-id3v2_version', '0', '-flush_packets', '1'];
  return spawn(
    'ffmpeg',
    [
      '-hide_banner',
      '-v',
      'error',
      ...soon,
      '-i',
      'pipe:0',
      ...FIRST_AUDIO,
      ...mp3,
      ...bare,
      'pipe:1',
    ],
    { env: programEnv() },
  );
}

/** A film that is being made out of pictures. */
export interface Film {
  /** Takes the next picture, as a PNG, and waits while ffmpeg is behind. Rejects once ffmpeg has stopped. */
  add(png: Uint8Array): Promise<void>;
  /** Resolves when the file is whole, and rejects with what ffmpeg said if it is not. Then there is no file. */
  finish(): Promise<void>;
  /** Gives up, where the pictures have failed. No file is left. */
  drop(): void;
}

/**
 * Makes an MP4 out of PNG pictures that arrive one by one, so many a second, with the sound of a file under them. H.264
 * and AAC, as every phone and YouTube can play them. The sound has to be as long as the pictures or longer: with an end
 * in `excerpt` that is checked before the first picture, to half a picture.
 *
 * The file gets its name only when it is whole. A film that broke off half way would play, and look finished.
 */
export function startFilm(
  out: string,
  fps: number,
  sound: string,
  excerpt?: Excerpt,
  /** The size of the film where its pictures are larger, in pixels. */
  size?: { readonly width: number; readonly height: number },
): Film {
  const pictures = ['-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', 'pipe:0'];
  // Pictures of a screen are sRGB in the full range. A film has the smaller range and half the colour of each line.
  const smaller = size ? `${size.width}:${size.height}:flags=area:` : '';
  const look = ['-vf', `scale=${smaller}out_color_matrix=bt709:out_range=tv,format=yuv420p`];
  const tags = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
  // Thin lines on a plain page: a slow search and little loss keep them sharp, and the file stays small.
  const video = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '15', ...look, ...tags];
  const audio = ['-c:a', 'aac', '-b:a', '256k', '-ar', '48000'];
  // ffmpeg stops by itself where the sound ends, and it reads pictures ahead: up to half a second can go missing unseen.
  if (excerpt?.to !== undefined) {
    const soundS = probe(sound).durationS;
    if (soundS < excerpt.to - 0.5 / fps)
      throw new Error(
        `The sound ends at ${soundS.toFixed(2)} s, before the pictures do at ${excerpt.to.toFixed(2)} s`,
      );
  }
  const unfinished = `${out}.part`;
  // Not through a link that somebody left under this name: it would lead the film elsewhere.
  rmSync(unfinished, { force: true });
  const child = spawn(
    'ffmpeg',
    [
      ...['-hide_banner', '-v', 'error', '-y'],
      ...pictures,
      ...audioInput(sound, excerpt),
      ...['-map', '0:v:0', '-map', '1:a:0'],
      ...video,
      ...audio,
      ...['-movflags', '+faststart', '-shortest', '-f', 'mp4', unfinished],
    ],
    { env: programEnv(), stdio: ['pipe', 'ignore', 'pipe'] },
  );
  let log = '';
  child.stderr.on('data', (words: Buffer) => (log += words.toString()));
  /** Whether all pictures were handed over before ffmpeg stopped. */
  let isWhole = false;
  let isDropped = false;
  const ended = new Promise<void>((resolve, reject) => {
    const fail = (why: string) => {
      rmSync(unfinished, { force: true });
      reject(new Error(why));
    };
    child.on('error', (error) => fail(`Could not start ffmpeg: ${error.message}`));
    child.on('close', (status) => {
      if (isDropped) return fail('The film was given up');
      if (status !== 0) return fail(`ffmpeg failed:\n${log}`);
      // It stops by itself where the sound ends.
      if (!isWhole) return fail('The sound is shorter than the pictures, so the film would be cut');
      renameSync(unfinished, out);
      resolve();
    });
  });
  // Nobody may wait for it yet, and a failure must not end the program before somebody asks.
  ended.catch(() => {});
  const { stdin } = child;
  /** Until it takes more, or has closed its end, which it does first when it stops. `ended` says why. */
  const takesMore = () =>
    new Promise<void>((resolve) => {
      const done = () => {
        for (const event of ['drain', 'close', 'error']) stdin.off(event, done);
        resolve();
      };
      for (const event of ['drain', 'close', 'error']) stdin.on(event, done);
    });
  stdin.on('error', () => {});
  return {
    async add(png) {
      if (stdin.writable && !stdin.write(png)) await takesMore();
      if (!stdin.writable) return ended;
    },
    finish() {
      // Asked a second time, it is as whole as it was.
      isWhole ||= stdin.writable;
      stdin.end();
      return ended;
    },
    drop() {
      isDropped = true;
      child.kill('SIGKILL');
    },
  };
}

export interface FileFacts {
  durationS: number;
  /** Tags by lower-case name: WebM files write `ARTIST` where others write `artist`. */
  tags: Partial<Record<string, string>>;
}

/** Reads a file's length and tags without decoding it. */
export function probe(file: string): FileFacts {
  const show = ['-v', 'error', '-show_entries', 'format=duration:format_tags', '-of', 'json'];
  const { format } = JSON.parse(run('ffprobe', [...show, file]).stdout.toString());
  const tags = Object.entries<string>(format.tags ?? {});
  return {
    durationS: Number(format.duration),
    tags: Object.fromEntries(tags.map(([name, value]) => [name.toLowerCase(), value])),
  };
}

const toNowhere = (filter: string) => [...FIRST_AUDIO, '-af', filter, '-f', 'null', '-'];
/** The mean of the channels. `-ac 1` would add them up at 0.71 each, and make most stereo 3 dB louder. */
const toMono = (sampleRate: number) => [
  ...FIRST_AUDIO,
  ...['-af', `aresample=${sampleRate}:ochl=mono:rematrix_maxval=1`, '-f', 'f32le', '-'],
];

/** Runs an audio filter for the measurements it logs, and returns the log. */
export function filterLog(file: string, filter: string, excerpt?: Excerpt): string {
  return ffmpeg([...audioInput(file, excerpt), ...toNowhere(filter)]).log;
}

/**
 * `filterLog` that does not hold this process up. ffmpeg is a program of its own, so many files that are
 * measured at once take a core each.
 */
export function filterLogSoon(file: string, filter: string, excerpt?: Excerpt): Promise<string> {
  const args = ['-hide_banner', ...QUIET, ...audioInput(file, excerpt), ...toNowhere(filter)];
  return new Promise((resolve, reject) =>
    execFile('ffmpeg', args, { maxBuffer: 2 ** 30, env: programEnv() }, (error, _, log) =>
      error ? reject(new Error(`ffmpeg failed:\n${log || error.message}`)) : resolve(log),
    ),
  );
}

export function decodeMono(file: string, sampleRate: number, excerpt?: Excerpt): Float32Array {
  return readFloats(ffmpeg([...audioInput(file, excerpt), ...toMono(sampleRate)]).stdout);
}

/** The channels of a file one by one. A mono file gives the same on both of two. */
export function decodeChannels(
  file: string,
  sampleRate: number,
  count: number,
): Float32Array<ArrayBuffer>[] {
  const shape = ['-ar', String(sampleRate), '-ac', String(count), '-f', 'f32le', '-'];
  const samples = readFloats(ffmpeg([...audioInput(file), ...FIRST_AUDIO, ...shape]).stdout);
  return Array.from({ length: count }, (_, channel) =>
    Float32Array.from({ length: samples.length / count }, (_, i) => samples[i * count + channel]!),
  );
}

/** `decodeMono` and `filterLog` at once. Decoding the file is most of the work in either. */
export function decodeMonoWithLog(
  file: string,
  sampleRate: number,
  filter: string,
): { mono: Float32Array; log: string } {
  const { stdout, log } = ffmpeg([
    ...audioInput(file),
    ...toNowhere(filter),
    ...toMono(sampleRate),
  ]);
  return { mono: readFloats(stdout), log };
}

function readFloats({ buffer, byteOffset, length }: Buffer): Float32Array {
  return new Float32Array(buffer.slice(byteOffset, byteOffset + length));
}
