// The one place that runs ffmpeg and ffprobe. Used by scripts/ and local-bridge/.
import {
  execFile,
  spawn,
  spawnSync,
  type ChildProcessWithoutNullStreams,
} from 'node:child_process';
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
